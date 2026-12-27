import { describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique, type TestUser } from "@/server/test/helpers";
import { POST as tweaks } from "./suggest-recipe-tweaks/route";
import { POST as recommend } from "./recommend-party-recipes/route";

const chat = vi.hoisted(() => ({ calls: 0, reply: "{}" }));
vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(async (opts: { parse: (c: string) => unknown }) => {
    chat.calls++;
    return opts.parse(chat.reply);
  }),
  embed: vi.fn(async () => null),
}));

const pro = (u: TestUser) => prisma.profile.update({ where: { id: u.id }, data: { subscriptionStatus: "active" } });

async function setup() {
  const ada = await makeUser("Ada");
  const bob = await makeUser("Bob");
  const eve = await makeUser("Eve");
  const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ada.id } });
  await prisma.partyMember.createMany({ data: [{ partyId: party.id, userId: ada.id }, { partyId: party.id, userId: bob.id }] });
  const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Chilli", normalizedName: unique("c") } });
  const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
  return { ada, bob, eve, party, recipe, meal };
}

describe("POST /api/v1/ai/suggest-recipe-tweaks", () => {
  it("needs a party meal, membership, Pro and a rating; then caches the tips", async () => {
    const { ada, bob, eve, party, meal } = await setup();
    expect((await call(tweaks, { as: ada, body: {} })).status).toBe(400);
    expect((await call(tweaks, { as: ada, body: { meal_id: meal.id } })).status).toBe(404); // no party yet
    await prisma.mealParty.create({ data: { mealId: meal.id, partyId: party.id } });
    expect((await call(tweaks, { as: eve, body: { meal_id: meal.id } })).status).toBe(404); // can't see it
    expect((await call(tweaks, { as: bob, body: { meal_id: meal.id } })).status).toBe(402);
    await pro(bob);
    expect((await call(tweaks, { as: bob, body: { meal_id: meal.id } })).status).toBe(409);

    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: ada.id, reaction: 1, tags: [], score: 0.2, note: "Too hot" } });
    chat.reply = JSON.stringify({
      headline: "Heat sank it", summary: "Ada found it too hot.",
      tips: [{ title: "Halve the chilli", reason: "Ada said too hot", lift: 99 }, { title: "" }],
    });
    const before = chat.calls;
    const res = await call(tweaks, { as: bob, body: { meal_id: meal.id } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ headline: "Heat sank it", summary: "Ada found it too hot.", tips: [{ title: "Halve the chilli", reason: "Ada said too hot", lift: 40 }], cached: false });
    expect((await prisma.mealScoreTweak.findUniqueOrThrow({ where: { mealId: meal.id } })).partyId).toBe(party.id);

    const again = await call(tweaks, { as: bob, body: { meal_id: meal.id } });
    expect(again.json.cached).toBe(true);
    expect(chat.calls).toBe(before + 1);
    expect((await call(tweaks, { as: bob, body: { meal_id: meal.id, force: true } })).json.cached).toBe(false);
  });

  it("refuses a non-member who can see the meal through an invite", async () => {
    const { ada, eve, party, meal } = await setup();
    await prisma.mealParty.create({ data: { mealId: meal.id, partyId: party.id } });
    await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: eve.id } });
    await pro(eve);
    expect((await call(tweaks, { as: eve, body: { meal_id: meal.id } })).status).toBe(403);
  });
});

describe("POST /api/v1/ai/recommend-party-recipes", () => {
  it("is for members only and needs a rating history", async () => {
    const { ada, eve, party, meal } = await setup();
    expect((await call(recommend, { as: eve, body: { party_id: party.id } })).status).toBe(404);
    await prisma.party.update({ where: { id: party.id }, data: { isPublic: true } });
    expect((await call(recommend, { as: eve, body: { party_id: party.id } })).status).toBe(403);

    await prisma.partyRecommendation.create({ data: { partyId: party.id, recipeId: meal.recipeId, rank: 0, reason: "old" } });
    const fresh = await call(recommend, { as: ada, body: { party_id: party.id } });
    expect(fresh.json).toEqual({ recommendations: [{ recipe_id: meal.recipeId, reason: "old" }], cached: true });

    const res = await call(recommend, { as: ada, body: { party_id: party.id, force: true } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ recommendations: [], cached: false, reason: "not-enough-history" });
    expect(await prisma.partyRecommendation.count({ where: { partyId: party.id } })).toBe(0);
  });

  it("runs the candidate search once the party has rated two recipes", async () => {
    const { ada, party, meal } = await setup();
    const other = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("s") } });
    const meal2 = await prisma.meal.create({ data: { recipeId: other.id, createdBy: ada.id } });
    await prisma.mealParty.createMany({ data: [{ mealId: meal.id, partyId: party.id }, { mealId: meal2.id, partyId: party.id }] });
    await prisma.mealRating.createMany({
      data: [{ mealId: meal.id, raterId: ada.id, reaction: 5, score: 0.9 }, { mealId: meal2.id, raterId: ada.id, reaction: 4, score: 0.7 }],
    });
    // No recipe here has an embedding, so there are no candidates.
    const res = await call(recommend, { as: ada, body: { party_id: party.id } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ recommendations: [], cached: false, reason: "no-candidates" });
  });
});

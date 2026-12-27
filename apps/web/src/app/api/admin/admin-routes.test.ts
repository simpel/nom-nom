import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique, type TestUser } from "@/server/test/helpers";

// The admin guard reads the request headers through next/headers; the tests
// set the bearer token it sees. OpenAI calls are mocked.
const state = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(state.token ? { authorization: `Bearer ${state.token}` } : {}),
}));
vi.mock("@/server/admin/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/admin/ai")>()),
  chatJson: vi.fn(),
  embed: vi.fn(async () => Array(1536).fill(0.01)),
}));

vi.mock("@/server/recipes/ai-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(),
  embed: vi.fn(async () => null),
}));

import { chatJson } from "@/server/admin/ai";
import { chatJson as recipeChatJson } from "@/server/recipes/ai-client";
import { POST as backfillEmbeddings } from "./backfill-recipe-embeddings/route";
import { POST as backfillVocabulary } from "./backfill-ingredient-vocabulary/route";
import { POST as healthScore } from "./generate-health-score/route";
import { POST as triggerInsight } from "./trigger-insight/route";
import { POST as memberMatch } from "./trigger-member-match/route";
import { POST as profileInsight } from "./trigger-profile-insight/route";

const routes = { backfillEmbeddings, backfillVocabulary, healthScore, triggerInsight, memberMatch, profileInsight };

async function post(handler: (req: Request) => Promise<Response>, as: TestUser | null, body: unknown = {}) {
  state.token = as?.token ?? null;
  const res = await handler(new Request("http://localhost:3060/api/admin/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json() };
}

async function makeAdmin() {
  const admin = await makeUser("Admin");
  await prisma.user.update({ where: { id: admin.id }, data: { role: "admin" } });
  return admin;
}

beforeEach(() => vi.mocked(chatJson).mockReset());

// generation_logs has no foreign keys: remove the logs these tests wrote (runs before the helpers delete the users).
const touched: string[] = [];
afterAll(async () => {
  await prisma.generationLog.deleteMany({ where: { entityId: { in: touched } } });
});

describe("admin API guard", () => {
  it.each(Object.entries(routes))("%s refuses the signed-out and non-admins with 403", async (_, handler) => {
    const user = await makeUser("Plain");
    expect((await post(handler, null)).status).toBe(403);
    expect((await post(handler, user)).status).toBe(403);
    expect(chatJson).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/trigger-insight", () => {
  it("validates the body", async () => {
    const admin = await makeAdmin();
    expect((await post(triggerInsight, admin, { party_id: "nope" })).status).toBe(400);
    expect((await post(triggerInsight, admin, {})).status).toBe(400);
    expect((await post(triggerInsight, admin, { party_id: crypto.randomUUID() })).status).toBe(404);
  });

  it("writes the party insight and logs the generation", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ada.id } });
    await prisma.partyMember.create({ data: { partyId: party.id, userId: ada.id } });
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    await prisma.mealParty.create({ data: { mealId: meal.id, partyId: party.id } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: ada.id, reaction: 5, score: 0.9 } });
    vi.mocked(chatJson).mockResolvedValue(JSON.stringify({
      summary_sentence: "Table enjoys **soup**.",
      recommendations: [{ title: "Stew", description: "Warm", cuisine: "nordic" }],
      member_matches: [{ member_id: ada.id, member_name: "Ada", explanation: "Loves soup." }],
    }));

    touched.push(party.id);
    const res = await post(triggerInsight, admin, { party_id: party.id });
    expect(res).toMatchObject({ status: 200, json: { success: true, skipped: false } });
    const prompt = vi.mocked(chatJson).mock.calls[0][2];
    expect(JSON.parse(prompt.replace("Data:\n", ""))).toMatchObject({
      party_name: "Table",
      recent_meals: [{ name: "Soup", avg_score: 0.9, member_ratings: { Ada: 0.9 } }],
      members: [{ id: ada.id, name: "Ada" }],
    });
    const insight = await prisma.partyInsight.findUniqueOrThrow({ where: { partyId: party.id } });
    expect(insight.summarySentence).toBe("Table enjoys **soup**.");
    expect(insight.memberMatches).toEqual([{ member_id: ada.id, member_name: "Ada", explanation: "Loves soup." }]);
    const log = await prisma.generationLog.findFirstOrThrow({ where: { entityId: party.id, generationType: "party_insight" } });
    expect(log).toMatchObject({ status: "success", modelUsed: expect.any(String) });
    expect(log.response).toContain("Table enjoys");

    // Up to date now: without force it is skipped and the model is not called again.
    expect((await post(triggerInsight, admin, { party_id: party.id })).json).toMatchObject({ skipped: true });
    expect(chatJson).toHaveBeenCalledTimes(1);
  });

  it("reports a bad model answer as 500 and logs nothing as success", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ada.id } });
    touched.push(party.id);
    vi.mocked(chatJson).mockResolvedValue("{\"nope\": true}");
    const res = await post(memberMatch, admin, { party_id: party.id });
    expect(res.status).toBe(500);
    expect(await prisma.partyInsight.findUnique({ where: { partyId: party.id } })).toBeNull();
  });
});

describe("POST /api/admin/trigger-profile-insight", () => {
  it("needs a profile with history", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    expect((await post(profileInsight, admin, {})).status).toBe(400);
    expect((await post(profileInsight, admin, { profile_id: crypto.randomUUID() })).status).toBe(404);
    expect((await post(profileInsight, admin, { profile_id: ada.id })).status).toBe(400);
  });

  it("writes the profile insight from logged and rated meals", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Tacos", normalizedName: unique("tacos"), cuisine: "mexican" } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: ada.id, reaction: 4, score: 0.8 } });
    vi.mocked(chatJson).mockResolvedValue(JSON.stringify({
      summary_sentence: "Ada enjoys tacos.",
      recommendations: [],
      health_analysis: { score: 70, summary: "Fine", details: [] },
    }));

    touched.push(ada.id);
    expect((await post(profileInsight, admin, { profile_id: ada.id })).status).toBe(200);
    const context = JSON.parse(vi.mocked(chatJson).mock.calls[0][2].replace("Data:\n", ""));
    expect(context.user_name).toBe("Ada");
    expect(context.top_cuisines).toEqual({ mexican: 2 });
    expect(context.recent_meals.map((m: { user_score: number | null }) => m.user_score)).toEqual([null, 0.8]);
    const insight = await prisma.profileInsight.findUniqueOrThrow({ where: { profileId: ada.id } });
    expect(insight).toMatchObject({ summarySentence: "Ada enjoys tacos.", healthAnalysis: { score: 70 } });
  });
});

describe("POST /api/admin/generate-health-score", () => {
  it("scores one recipe and fails one without ingredients", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    const empty = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Air", normalizedName: unique("air") } });
    const recipe = await prisma.recipe.create({
      data: {
        ownerId: ada.id, name: "Salad", normalizedName: unique("salad"),
        ingredientGroups: [{ name: null, ingredients: [{ ingredient: "lettuce" }] }],
      },
    });
    const reply = JSON.stringify({
      health_score: 88, health_verdict: "Super", health_rationale: "Greens.",
      health_breakdown: { positives: ["Greens"], cooking_impact: "Raw.", macros: { calories: 100, protein_g: 2, carbs_g: 5, fat_g: 1 } },
      canonical_ingredients: ["lettuce"],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(recipeChatJson).mockImplementation(async (opts: any) => opts.parse(reply));

    touched.push(recipe.id);
    expect((await post(healthScore, admin, { recipe_id: "x" })).status).toBe(400);
    expect((await post(healthScore, admin, { recipe_id: empty.id })).json).toMatchObject({ updated: 0, failed: 1, error: "Air: no ingredients to analyze" });
    expect((await post(healthScore, admin, { recipe_id: recipe.id })).json).toMatchObject({ success: true, updated: 1 });
    const saved = await prisma.recipe.findUniqueOrThrow({ where: { id: recipe.id } });
    expect(saved).toMatchObject({ healthScore: 88, healthVerdict: "Nutritious", healthRationale: "Greens.", canonicalIngredients: ["lettuce"] });
  });
});

describe("POST /api/admin/backfill-ingredient-vocabulary", () => {
  it("queues canonicalisation for a recipe with ingredients", async () => {
    const admin = await makeAdmin();
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({
      data: { ownerId: ada.id, name: "Bread", normalizedName: unique("bread"), ingredientGroups: [{ ingredients: [{ ingredient: "flour" }] }] },
    });
    const { enqueued } = await import("@/server/api/jobs");
    expect((await post(backfillVocabulary, admin, { recipe_id: recipe.id })).json).toMatchObject({ success: true, queued: 1 });
    expect(enqueued).toContainEqual({ name: "canonicalize-ingredients", data: { recipeId: recipe.id } });
  });
});

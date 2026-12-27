import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique, type TestUser } from "@/server/test/helpers";
import { createParty } from "@/server/parties/test-parties";
import { DELETE as unfollow, GET as followState, POST as follow } from "./[id]/follow/route";
import { GET as insights } from "./[id]/insights/route";
import { DELETE as deleteNote, PUT as putNote } from "./[id]/recipe-notes/[recipeId]/route";
import { GET as listNotes } from "./recipe-notes/route";
import { GET as suggestions } from "./suggestions/route";

const followCall = (fn: typeof follow, as: TestUser, id: string, method = "POST") => call(fn, { as, params: { id }, method });

describe("/api/v1/parties/:id/follow", () => {
  it("lets an outsider follow a public party and tells its creator", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });

    expect((await followCall(followState, eve, party.id, "GET")).json).toEqual({ following: false, can_follow: true });
    const res = await followCall(follow, eve, party.id);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ party_id: party.id, user_id: eve.id });
    expect((await followCall(follow, eve, party.id)).status).toBe(200); // again is fine
    const notes = await prisma.notification.findMany({ where: { userId: ada.id, partyId: party.id, kind: "party_followed" } });
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toBe("Eve is now following Friday Feast.");
    expect((await followCall(followState, eve, party.id, "GET")).json).toEqual({ following: true, can_follow: true });

    expect((await followCall(unfollow, eve, party.id, "DELETE")).status).toBe(204);
    expect(await prisma.partyFollower.count({ where: { partyId: party.id, userId: eve.id } })).toBe(0);
  });

  it("refuses members of this party, private parties and unknown ones", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    await prisma.partyMember.create({ data: { partyId: party.id, userId: bob.id } });
    const secret = await createParty(ada);

    expect((await followCall(follow, ada, party.id)).status).toBe(409); // the creator
    expect((await followCall(follow, bob, party.id)).status).toBe(409); // a member
    expect((await followCall(followState, bob, party.id, "GET")).json.can_follow).toBe(false);
    expect((await followCall(follow, eve, secret.id)).status).toBe(404);
    expect((await followCall(follow, eve, crypto.randomUUID())).status).toBe(404);
  });

  it("lets a member of ANOTHER party follow (the old policy's pm.party_id = pm.party_id bug)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    await createParty(eve); // Eve is a member of some party
    const party = await createParty(ada, { is_public: true });
    expect((await followCall(follow, eve, party.id)).status).toBe(200);
  });

  it("an invited private-party guest can see the party but not follow it", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeId: bob.id } });
    expect((await followCall(follow, bob, party.id)).status).toBe(403);
  });
});

describe("GET /api/v1/parties/:id/insights", () => {
  it("serves members and public readers, 204 before there are any, 404 to strangers", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await createParty(ada);
    expect((await call(insights, { as: ada, params: { id: party.id } })).status).toBe(204);
    await prisma.partyInsight.create({ data: { partyId: party.id, summarySentence: "Loves heat" } });
    const res = await call(insights, { as: ada, params: { id: party.id } });
    expect(res).toMatchObject({ status: 200, json: { party_id: party.id, summary_sentence: "Loves heat" } });
    expect((await call(insights, { as: eve, params: { id: party.id } })).status).toBe(404);
    await prisma.party.update({ where: { id: party.id }, data: { isPublic: true } });
    expect((await call(insights, { as: eve, params: { id: party.id } })).status).toBe(200);
  });
});

describe("party recipe notes", () => {
  it("one note per party per recipe, written and read by members only", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    await prisma.partyMember.create({ data: { partyId: party.id, userId: bob.id } });
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Chilli", normalizedName: unique("chilli"), isPublic: true } });
    const secret = await prisma.recipe.create({ data: { ownerId: eve.id, name: "Secret", normalizedName: unique("secret"), isPublic: false } });
    const put = (as: TestUser, recipeId: string, body: unknown) =>
      call(putNote, { as, params: { id: party.id, recipeId }, method: "PUT", body });

    const first = await put(bob, recipe.id, { body: " Halve the chilli " });
    expect(first).toMatchObject({ status: 200, json: { body: "Halve the chilli", updated_by: bob.id } });
    const second = await put(ada, recipe.id, { body: "Second note" });
    expect(second.json.id).toBe(first.json.id); // replaced, not added
    expect(await prisma.partyRecipeNote.count({ where: { partyId: party.id, recipeId: recipe.id } })).toBe(1);

    const read = await call(listNotes, { as: bob, query: { recipe_id: recipe.id } });
    expect(read.json.map((n: { body: string }) => n.body)).toEqual(["Second note"]);
    expect((await call(listNotes, { as: eve, query: { recipe_id: recipe.id } })).json).toEqual([]);
    expect((await call(listNotes, { as: eve, query: { recipe_id: "nope" } })).status).toBe(400);

    expect((await put(eve, recipe.id, { body: "Sneaky" })).status).toBe(403); // sees the public party, isn't in it
    expect((await put(ada, secret.id, { body: "On a recipe I can't read" })).status).toBe(404);
    expect((await put(ada, recipe.id, { body: 5 })).status).toBe(400);
    expect((await call(deleteNote, { as: eve, params: { id: party.id, recipeId: recipe.id }, method: "DELETE" })).status).toBe(403);

    expect((await put(ada, recipe.id, { body: "   " })).status).toBe(204); // empty deletes
    expect(await prisma.partyRecipeNote.count({ where: { partyId: party.id, recipeId: recipe.id } })).toBe(0);
    await put(ada, recipe.id, { body: "Back" });
    expect((await call(deleteNote, { as: bob, params: { id: party.id, recipeId: recipe.id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.partyRecipeNote.count({ where: { partyId: party.id, recipeId: recipe.id } })).toBe(0);
  });
});

describe("GET /api/v1/parties/suggestions", () => {
  it("suggests public parties you're not in and don't follow", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const open = await createParty(ada, { is_public: true });
    const followed = await createParty(ada, { is_public: true });
    const closed = await createParty(ada);
    const mine = await createParty(eve, { is_public: true });
    await prisma.partyFollower.create({ data: { partyId: followed.id, userId: eve.id } });

    const res = await call(suggestions, { as: eve, query: { limit: "50" } });
    expect(res.status).toBe(200);
    const ids = res.json.map((s: { party_id: string }) => s.party_id);
    expect(ids).toContain(open.id);
    expect(ids).not.toContain(followed.id);
    expect(ids).not.toContain(closed.id);
    expect(ids).not.toContain(mine.id);
    expect(res.json.find((s: { party_id: string }) => s.party_id === open.id)).toEqual({
      party_id: open.id, similar_party_id: null, similarity: null, shared_cuisine: null,
    });
    expect((await call(suggestions, { as: eve, query: { limit: "500" } })).status).toBe(400);
  });

  it("ranks parties by how close their meals are to yours and names a shared cuisine", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const vec = (hot: number) => `[${Array.from({ length: 1536 }, (_, i) => (i === hot ? 1 : 0)).join(",")}]`;
    async function serve(partyId: string, owner: string, cuisine: string, hot: number) {
      const recipe = await prisma.recipe.create({ data: { ownerId: owner, name: cuisine, normalizedName: unique(cuisine), cuisine } });
      await prisma.$executeRaw`update recipes set embedding = ${vec(hot)}::vector where id = ${recipe.id}::uuid`;
      const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: owner } });
      await prisma.mealParty.create({ data: { mealId: meal.id, partyId } });
    }
    const mine = await createParty(eve);
    const near = await createParty(ada, { is_public: true });
    const far = await createParty(ada, { is_public: true });
    await serve(mine.id, eve.id, "italian", 0);
    await serve(near.id, ada.id, "italian", 0);
    await serve(far.id, ada.id, "thai", 7);

    const res = await call(suggestions, { as: eve, query: { limit: "50" } });
    const ids = res.json.map((s: { party_id: string }) => s.party_id);
    expect(ids.indexOf(near.id)).toBeLessThan(ids.indexOf(far.id));
    expect(res.json[ids.indexOf(near.id)]).toMatchObject({ similar_party_id: mine.id, similarity: 1, shared_cuisine: "italian" });
    expect(res.json[ids.indexOf(far.id)]).toMatchObject({ similar_party_id: mine.id, similarity: 0, shared_cuisine: null });
  });
});

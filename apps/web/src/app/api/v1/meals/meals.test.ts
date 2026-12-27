import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf, partyWith, recipeOf, serve } from "@/server/meals/fixtures";
import { POST } from "./route";
import { DELETE, GET, PATCH } from "./[id]/route";

const photo = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe("POST /api/v1/meals", () => {
  it("logs a meal of the cook's own recipe and ignores client-set ids", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const recipe = await recipeOf(ada);
    const res = await call(POST, {
      as: ada,
      body: { recipe_id: recipe.id, created_by: eve.id, notes: "taco night", eaten_on: "2026-12-24", effort: 2, title: "  " },
    });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ recipe_id: recipe.id, created_by: ada.id, notes: "taco night", effort: 2, title: null });
    expect(res.json.eaten_on.slice(0, 10)).toBe("2026-12-24");
  });

  it("refuses someone else's recipe, a bad body, photos before the meal exists, and signed-out callers", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const recipe = await recipeOf(ada, true);
    expect((await call(POST, { as: eve, body: { recipe_id: recipe.id } })).status).toBe(403);
    expect((await call(POST, { as: ada, body: { recipe_id: recipe.id, effort: 9 } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { recipe_id: recipe.id, eaten_on: "yesterday" } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { recipe_id: recipe.id, photo_paths: ["meal-photos/x/y.jpg"] } })).status).toBe(400);
    expect((await call(POST, { as: null, body: { recipe_id: recipe.id } })).status).toBe(401);
  });
});

describe("GET /api/v1/meals/:id", () => {
  it("shows the meal to participants and public-party readers, never to outsiders", async () => {
    const [ada, bea, fay, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Fay"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    expect((await call(GET, { as: eve, params: { id: meal.id } })).status).toBe(404);

    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);
    await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: fay.id } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: bea.id, reaction: 4, score: 0.8 } });

    const asBea = await call(GET, { as: bea, params: { id: meal.id } });
    expect(asBea.status).toBe(200);
    expect(asBea.json.meal.id).toBe(meal.id);
    expect(asBea.json.recipe.id).toBe(meal.recipeId);
    expect(asBea.json.ratings).toHaveLength(1);
    expect(asBea.json.meal_parties).toHaveLength(1);
    // meal_invites_select: only the inviter and invitee see an invite.
    expect(asBea.json.invites).toHaveLength(0);
    expect(asBea.json.profiles.map((p: { id: string }) => p.id)).toContain(ada.id);

    const asFay = await call(GET, { as: fay, params: { id: meal.id } });
    expect(asFay.status).toBe(200);
    expect(asFay.json.invites).toHaveLength(1);

    expect((await call(GET, { as: eve, params: { id: meal.id } })).status).toBe(404);
    await prisma.party.update({ where: { id: party.id }, data: { isPublic: true } });
    const asEve = await call(GET, { as: eve, params: { id: meal.id } });
    expect(asEve.status).toBe(200);
    // The recipe is private and Eve only reads the meal through a public party.
    expect(asEve.json.recipe).toBeNull();
    expect((await call(GET, { as: eve, params: { id: "not-a-uuid" } })).status).toBe(404);
  });
});

describe("PATCH /api/v1/meals/:id", () => {
  it("lets the cook edit, touches the meal's parties, and checks photo keys", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);
    const before = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;

    const res = await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { notes: "more salt", repeat_desire: 2, created_by: eve.id } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ notes: "more salt", repeat_desire: 2, created_by: ada.id });
    const after = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;
    expect(after.getTime()).toBeGreaterThan(before.getTime());

    expect((await call(PATCH, { as: bea, params: { id: meal.id }, method: "PATCH", body: { notes: "x" } })).status).toBe(403);
    expect((await call(PATCH, { as: eve, params: { id: meal.id }, method: "PATCH", body: { notes: "x" } })).status).toBe(404);
    expect((await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { effort: "lots" } })).status).toBe(400);
    const foreign = await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { photo_paths: [`meal-photos/${party.id}/a.jpg`] } });
    expect(foreign.status).toBe(400);

    const othersRecipe = await recipeOf(eve, true);
    expect((await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { recipe_id: othersRecipe.id } })).status).toBe(403);
  });

  it("deletes photos dropped from photo_paths, and every photo when the meal goes", async () => {
    const { putObject, signedUrl } = await import("@/server/api/storage");
    const ada = await makeUser("Ada");
    const meal = await mealOf(ada);
    const a = await putObject("meal-photos", meal.id, photo(), "image/jpeg");
    const b = await putObject("meal-photos", meal.id, photo(), "image/jpeg");
    const exists = async (key: string) => (await fetch(await signedUrl(key))).status === 200;

    const set = await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { photo_paths: [a, b, a] } });
    expect(set.json.photo_paths).toEqual([a, b]);
    await call(PATCH, { as: ada, params: { id: meal.id }, method: "PATCH", body: { photo_paths: [b] } });
    expect(await exists(a)).toBe(false);
    expect(await exists(b)).toBe(true);

    expect((await call(DELETE, { as: ada, params: { id: meal.id }, method: "DELETE" })).status).toBe(204);
    expect(await exists(b)).toBe(false);
    expect(await prisma.meal.findUnique({ where: { id: meal.id } })).toBeNull();
  });
});

describe("DELETE /api/v1/meals/:id", () => {
  it("is the cook's alone", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);
    expect((await call(DELETE, { as: eve, params: { id: meal.id }, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: bea, params: { id: meal.id }, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: ada, params: { id: meal.id }, method: "DELETE" })).status).toBe(204);
  });
});

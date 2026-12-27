import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { enqueued } from "@/server/api/jobs";
import { call, makeUser, unique } from "@/server/test/helpers";
import { POST } from "./route";
import { DELETE, GET, PATCH } from "./[id]/route";

const groups = [{ name: null, ingredients: [{ quantity: "2", measurement: "", ingredient: "eggs" }] }];
const jobsFor = (id: string) => enqueued.filter((j) => j.data.recipeId === id).map((j) => j.name);

async function partyWith(...ids: string[]) {
  const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ids[0] } });
  await prisma.partyMember.createMany({ data: ids.map((userId) => ({ partyId: party.id, userId })) });
  return party;
}

describe("POST /api/v1/recipes", () => {
  it("needs a signed-in caller and a name", async () => {
    expect((await call(POST, { as: null, body: { name: "Soup" } })).status).toBe(401);
    const ada = await makeUser("Ada");
    expect((await call(POST, { as: ada, body: { name: "  !! " } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { name: "Soup", effort: 7 } })).status).toBe(400);
  });

  it("creates the caller's recipe, ignores owner and score fields, syncs its cuisine, queues the trigger jobs", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const cuisine = unique("Zz Kitchen");
    const res = await call(POST, {
      as: ada,
      body: { name: "  Köttbullar  med  sås ", owner_id: bob.id, health_score: 99, cuisine, ingredient_groups: groups },
    });
    expect(res.status).toBe(200);
    expect(res.json.owner_id).toBe(ada.id);
    expect(res.json.name).toBe("Köttbullar med sås");
    expect(res.json.normalized_name).toBe("kottbullar med sas");
    expect(res.json.health_score).toBeNull();
    expect(res.json.is_public).toBe(true);
    const slug = cuisine.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const category = await prisma.category.findUnique({ where: { slug } });
    expect(category).not.toBeNull();
    expect(enqueued.some((j) => j.name === "generate-category-photo" && j.data.categoryId === category!.id)).toBe(true);
    expect(jobsFor(res.json.id)).toEqual(expect.arrayContaining(["embed-recipe", "canonicalize-ingredients", "analyze-recipe-steps"]));
    await prisma.category.delete({ where: { slug } });

    // Same name again: the existing recipe, not a duplicate.
    const again = await call(POST, { as: ada, body: { name: "kottbullar med sas!" } });
    expect(again.json.id).toBe(res.json.id);
  });
});

describe("/api/v1/recipes/[id]", () => {
  it("reads: owner, public, party-shared; a stranger gets 404 for a private one", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const secret = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Secret", normalizedName: unique("s"), isPublic: false } });
    const pub = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Pub", normalizedName: unique("p") } });
    expect((await call(GET, { as: eve, params: { id: secret.id } })).status).toBe(404);
    expect((await call(GET, { as: eve, params: { id: pub.id } })).status).toBe(200);
    expect((await call(GET, { as: ada, params: { id: secret.id } })).status).toBe(200);

    const party = await partyWith(ada.id, bob.id);
    const meal = await prisma.meal.create({ data: { recipeId: secret.id, createdBy: ada.id } });
    expect((await call(GET, { as: bob, params: { id: secret.id } })).status).toBe(404);
    await prisma.mealParty.create({ data: { mealId: meal.id, partyId: party.id } });
    expect((await call(GET, { as: bob, params: { id: secret.id } })).status).toBe(200);
    expect((await call(GET, { as: bob, params: { id: "nope" } })).status).toBe(404);
  });

  it("only the owner edits; a reader gets 403, a stranger 404", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const secret = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Secret", normalizedName: unique("s"), isPublic: false } });
    const pub = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Pub", normalizedName: unique("p") } });
    expect((await call(PATCH, { as: eve, params: { id: secret.id }, body: { name: "Mine" }, method: "PATCH" })).status).toBe(404);
    expect((await call(PATCH, { as: eve, params: { id: pub.id }, body: { name: "Mine" }, method: "PATCH" })).status).toBe(403);
    expect((await call(PATCH, { as: ada, params: { id: pub.id }, body: { serves: 0 }, method: "PATCH" })).status).toBe(400);
    const res = await call(PATCH, { as: ada, params: { id: pub.id }, body: { name: "Better pub", owner_id: eve.id }, method: "PATCH" });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ name: "Better pub", normalized_name: "better pub", owner_id: ada.id });
    // Renaming onto another of your recipes is a conflict.
    expect((await call(PATCH, { as: ada, params: { id: secret.id }, body: { name: "better PUB" }, method: "PATCH" })).status).toBe(409);
  });

  it("resets the health score when what goes in changes, and keeps it otherwise", async () => {
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({
      data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e"), ingredientGroups: groups, healthScore: 70, healthVerdict: "Balanced" },
    });
    const keep = await call(PATCH, { as: ada, params: { id: recipe.id }, body: { effort: 1, ingredient_groups: groups }, method: "PATCH" });
    expect(keep.json.health_score).toBe(70);
    const changed = await call(PATCH, {
      as: ada, params: { id: recipe.id }, method: "PATCH",
      body: { ingredient_groups: [{ name: "Sauce", ingredients: [{ ingredient: "cream" }] }] },
    });
    expect(changed.json.health_score).toBeNull();
    expect(changed.json.health_verdict).toBeNull();
    expect(jobsFor(recipe.id)).toEqual(expect.arrayContaining(["canonicalize-ingredients", "analyze-recipe-steps"]));
  });

  it("only stores photo keys uploaded under the recipe", async () => {
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e") } });
    const other = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Ham", normalizedName: unique("h") } });
    const bad = await call(PATCH, { as: ada, params: { id: recipe.id }, body: { photo_paths: [`recipe-photos/${other.id}/a.jpg`] }, method: "PATCH" });
    expect(bad.status).toBe(400);
    const key = `recipe-photos/${recipe.id}/a.jpg`;
    const ok = await call(PATCH, { as: ada, params: { id: recipe.id }, body: { photo_paths: [key, key] }, method: "PATCH" });
    expect(ok.json.photo_paths).toEqual([key]);
  });

  it("deletes: hides a cooked recipe, removes an uncooked one, strangers can't", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const cooked = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Cooked", normalizedName: unique("c") } });
    await prisma.meal.create({ data: { recipeId: cooked.id, createdBy: ada.id } });
    const fresh = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Fresh", normalizedName: unique("f"), isPublic: false } });

    expect((await call(DELETE, { as: eve, params: { id: fresh.id }, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: eve, params: { id: cooked.id }, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: ada, params: { id: cooked.id }, method: "DELETE" })).status).toBe(204);
    expect((await prisma.recipe.findUnique({ where: { id: cooked.id } }))?.isDeleted).toBe(true);
    // A hidden public recipe is no longer public to strangers.
    expect((await call(GET, { as: eve, params: { id: cooked.id } })).status).toBe(404);
    expect((await call(DELETE, { as: ada, params: { id: fresh.id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.recipe.findUnique({ where: { id: fresh.id } })).toBeNull();
  });
});

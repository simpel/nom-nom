import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { loadRatingModel, loadTermRecipes } from "@/utils/rating-model";
import { flavorProfile } from "./flavor-profile";
import { suggestRecipesForParty } from "./party-suggestions";
import { toVector } from "./ai";

// Reference rows these tests add (taxonomy terms, vocabulary) are removed afterwards.
const terms: string[] = [];
const vocabulary: string[] = [];
afterAll(async () => {
  await prisma.recipe.updateMany({ where: { recipeKindId: { in: terms } }, data: { recipeKindId: null } });
  await prisma.taxonomyTerm.deleteMany({ where: { id: { in: terms } } });
  await prisma.ingredientVocabulary.deleteMany({ where: { id: { in: vocabulary } } });
});

async function party(ownerId: string, memberIds: string[]) {
  const p = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ownerId } });
  await prisma.partyMember.createMany({ data: memberIds.map((userId) => ({ partyId: p.id, userId })) });
  return p;
}

async function cooked(ownerId: string, opts: { partyId?: string; ingredients?: string[] } = {}) {
  const recipe = await prisma.recipe.create({ data: { ownerId, name: unique("dish"), normalizedName: unique("dish") } });
  for (const id of opts.ingredients ?? []) {
    await prisma.recipeIngredientCanonical.create({ data: { recipeId: recipe.id, rawText: "x", canonicalIngredientId: id } });
  }
  const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ownerId } });
  if (opts.partyId) await prisma.mealParty.create({ data: { mealId: meal.id, partyId: opts.partyId } });
  return { recipe, meal };
}

describe("flavorProfile", () => {
  it("scores ingredients seen in two or more of a person's rated recipes, or a party's members'", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const garlic = await prisma.ingredientVocabulary.create({ data: { canonicalName: unique("garlic"), category: "produce" } });
    const saffron = await prisma.ingredientVocabulary.create({ data: { canonicalName: unique("saffron"), category: "spice" } });
    vocabulary.push(garlic.id, saffron.id);
    const table = await party(ada.id, [ada.id, bob.id]);

    const a = await cooked(ada.id, { partyId: table.id, ingredients: [garlic.id, saffron.id] });
    const b = await cooked(ada.id, { partyId: table.id, ingredients: [garlic.id] });
    await prisma.mealRating.createMany({
      data: [
        { mealId: a.meal.id, raterId: ada.id, reaction: 5 },
        { mealId: b.meal.id, raterId: ada.id, reaction: 4 },
        { mealId: a.meal.id, raterId: bob.id, reaction: 1 },
        // Eve is not a member: her rating does not count for the party.
        { mealId: b.meal.id, raterId: eve.id, reaction: -1 },
      ],
    });

    const ada_ = await flavorProfile("person", ada.id);
    expect(ada_).toEqual([
      { canonical_ingredient_id: garlic.id, canonical_name: garlic.canonicalName, category: "produce", sample_size: 2, loved_pct: 90, polarization: 10, sentiment: "loved" },
    ]);

    const table_ = await flavorProfile("party", table.id);
    // Recipe a: mean(1.0, 0.2) = 0.6; recipe b: 0.8 → garlic 70, spread 10.
    expect(table_).toEqual([expect.objectContaining({ canonical_ingredient_id: garlic.id, sample_size: 2, loved_pct: 70, polarization: 10, sentiment: "loved" })]);
    expect(await flavorProfile("person", eve.id)).toEqual([]);
  });
});

describe("suggestRecipesForParty", () => {
  it("suggests public recipes near what the party liked, never ones it ate or private ones", async () => {
    const ada = await makeUser("Ada");
    const table = await party(ada.id, [ada.id]);
    const liked = await cooked(ada.id, { partyId: table.id });
    await prisma.mealRating.create({ data: { mealId: liked.meal.id, raterId: ada.id, reaction: 5 } });
    const near = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Near", normalizedName: unique("near") } });
    const hidden = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Hidden", normalizedName: unique("hidden"), isPublic: false } });
    const direction = Array.from({ length: 1536 }, (_, i) => (i % 7 === 3 ? 1 : 0.001));
    for (const id of [liked.recipe.id, near.id, hidden.id]) {
      await prisma.$executeRaw`update recipes set embedding = ${toVector(direction)}::vector where id = ${id}::uuid`;
    }

    const suggestions = await suggestRecipesForParty(table.id, 500);
    const ids = suggestions.map((s) => s.id);
    expect(ids).toContain(near.id);
    expect(ids).not.toContain(liked.recipe.id);
    expect(ids).not.toContain(hidden.id);
    expect(suggestions.find((s) => s.id === near.id)?.similarity).toBeCloseTo(1, 5);
  });

  it("suggests nothing for a party with no liked meals", async () => {
    const ada = await makeUser("Ada");
    expect(await suggestRecipesForParty((await party(ada.id, [ada.id])).id)).toEqual([]);
  });
});

describe("rating model", () => {
  it("counts recipes per term and ratings per tag", async () => {
    const ada = await makeUser("Ada");
    const term = await prisma.taxonomyTerm.create({ data: { dimension: "recipe_kind", slug: unique("kind"), name: "Kind", ratingTraits: ["saucy"] } });
    terms.push(term.id);
    const tag = unique("tag");
    const { recipe, meal } = await cooked(ada.id);
    await prisma.recipe.update({ where: { id: recipe.id }, data: { recipeKindId: term.id } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: ada.id, reaction: 4, tags: [tag] } });

    const model = await loadRatingModel();
    expect(model.terms.find((t) => t.id === term.id)).toMatchObject({ dimension: "recipe_kind", rating_traits: ["saucy"], created_at: expect.any(String) });
    expect(model.recipeCounts.get(term.id)).toBe(1);
    expect(model.tagUsage.get(tag)).toBe(1);
    expect(model.tags.every((t) => typeof t.is_positive === "boolean")).toBe(true);
    expect(await loadTermRecipes(term.id)).toEqual([{ id: recipe.id, name: recipe.name }]);
  });
});

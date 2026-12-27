import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique, type TestUser } from "@/server/test/helpers";
import { POST as parse } from "./parse-recipe/route";
import { POST as health } from "./analyze-recipe-health/route";
import { POST as recipePhoto } from "./generate-recipe-photo/route";
import { POST as mealPhoto } from "./generate-meal-photo/route";

// The model is mocked: each feature answers with the reply set in `replies`.
const replies: Record<string, string> = {};
vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(async (opts: { feature: string; parse: (c: string) => unknown }) => {
    const parsed = opts.parse(replies[opts.feature] ?? "{}");
    if (parsed === null) throw new Error("unparseable");
    return parsed;
  }),
  embed: vi.fn(async () => null),
  generateImage: vi.fn(async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    return { bytes, base64: Buffer.from(bytes).toString("base64") };
  }),
}));

const pro = (u: TestUser) => prisma.profile.update({ where: { id: u.id }, data: { subscriptionStatus: "active" } });
const groups = [{ name: null, ingredients: [{ quantity: "2", measurement: "", ingredient: "eggs" }] }];
let cuisineSlug: string;
const slugs: string[] = [];
afterAll(() => prisma.taxonomyTerm.deleteMany({ where: { dimension: "cuisine", slug: { in: slugs } } }));

beforeEach(async () => {
  cuisineSlug = unique("testcuisine").replace(/-/g, "_");
  slugs.push(cuisineSlug);
  await prisma.taxonomyTerm.create({ data: { dimension: "cuisine", slug: cuisineSlug, name: "Test" } });
  replies["recipe-photo-brief"] = JSON.stringify({ resolved_dish: "Eggs", resolved_elements: "soft", resolved_garnish: "chives", resolved_beverage: "tea" });
  replies["analyze-recipe-health"] = JSON.stringify({
    health_score: 72.4, health_verdict: "Great", health_rationale: "Eggs.",
    health_breakdown: { positives: ["Protein"], cooking_impact: "Boiled.", macros: { calories: 150, protein_g: 12, carbs_g: 1, fat_g: 10 } },
    canonical_ingredients: ["egg"], cuisine: cuisineSlug,
  });
});

describe("POST /api/v1/ai/parse-recipe", () => {
  it("validates the photos and returns one recipe with resolved terms", async () => {
    const ada = await makeUser("Ada");
    expect((await call(parse, { as: null, body: { images: [{ data: "x" }] } })).status).toBe(401);
    expect((await call(parse, { as: ada, body: { images: [] } })).status).toBe(400);
    replies["parse-recipe"] = "```json\n" + JSON.stringify([
      { name: "Eggs", serves: 2, cuisine: cuisineSlug, ingredients: [{ quantity: 2, measurement: null, ingredient: "eggs" }], instructions: ["Boil"] },
      { instructions: ["Peel"], health_score: 130 },
    ]) + "\n```";
    const res = await call(parse, { as: ada, body: { images: [{ data: "aGk=", mime_type: "image/jpeg" }] } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      name: "Eggs", serves: 2, cuisine: cuisineSlug, health_score: 100, health_verdict: "Nutritious",
      ingredient_groups: [{ name: null, ingredients: [{ quantity: "2", measurement: "", ingredient: "eggs" }] }],
      instructions: ["Boil", "Peel"],
    });
    expect(res.json.cuisine_id).toBeTruthy();
  });

  it("registers a recipe kind nobody has seen, with its rating traits", async () => {
    const ada = await makeUser("Ada");
    const kind = unique("Zz Bake");
    replies["parse-recipe"] = JSON.stringify({ name: "Bake", recipe_kind: kind, ingredient_groups: [] });
    replies["taxonomy-traits"] = JSON.stringify({ traits: ["crust", "nonsense"] });
    const res = await call(parse, { as: ada, body: { images: [{ data: "aGk=" }] } });
    expect(res.status).toBe(200);
    const term = await prisma.taxonomyTerm.findUniqueOrThrow({ where: { id: res.json.recipe_kind_id } });
    expect(term).toMatchObject({ dimension: "recipe_kind", ratingTraits: ["crust"], aliases: [kind.toLowerCase()] });
    expect(res.json.recipe_kind).toBe(term.name);
    await prisma.taxonomyTerm.delete({ where: { id: term.id } });
  });
});

describe("POST /api/v1/ai/analyze-recipe-health", () => {
  it("scores the stored recipe and saves it; a reader saves the score but not the cuisine", async () => {
    const ada = await makeUser("Ada");
    const olle = await makeUser("Olle");
    const eve = await makeUser("Eve");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e"), ingredientGroups: groups } });
    const secret = await prisma.recipe.create({ data: { ownerId: ada.id, name: "S", normalizedName: unique("s"), ingredientGroups: groups, isPublic: false } });

    expect((await call(health, { as: eve, body: { recipe_id: secret.id } })).status).toBe(404);
    expect((await call(health, { as: eve, body: { name: "Air", ingredient_groups: [] } })).status).toBe(400);

    const reader = await call(health, { as: olle, body: { recipe_id: recipe.id, name: "Forged", ingredient_groups: [] } });
    expect(reader.status).toBe(200);
    expect(reader.json).toMatchObject({ health_score: 72, health_verdict: "Balanced", cuisine: cuisineSlug });
    let row = await prisma.recipe.findUniqueOrThrow({ where: { id: recipe.id } });
    expect(row.healthScore).toBe(72);
    expect(row.cuisine).toBeNull();

    await call(health, { as: ada, body: { recipe_id: recipe.id } });
    row = await prisma.recipe.findUniqueOrThrow({ where: { id: recipe.id } });
    expect(row.cuisine).toBe(cuisineSlug);
    expect(row.cuisineId).toBeTruthy();
    await prisma.category.deleteMany({ where: { slug: cuisineSlug.replace(/_/g, "-") } });

    // Without a recipe the body is scored and nothing is saved.
    const free = await call(health, { as: eve, body: { name: "Eggs", ingredient_groups: groups } });
    expect(free.status).toBe(200);
  });
});

describe("POST /api/v1/ai/generate-recipe-photo and generate-meal-photo", () => {
  it("draws a photo for the owner with Pro and puts it first", async () => {
    const ada = await makeUser("Ada");
    const olle = await makeUser("Olle");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e") } });

    expect((await call(recipePhoto, { as: ada, body: {} })).status).toBe(400);
    expect((await call(recipePhoto, { as: olle, body: { recipe_id: recipe.id } })).status).toBe(403);
    expect((await call(recipePhoto, { as: ada, body: { recipe_id: recipe.id } })).status).toBe(402);
    await pro(ada);

    const stale = await call(recipePhoto, { as: ada, body: { recipe_id: recipe.id, expected_cover: "recipe-photos/x/y.jpg" } });
    expect(stale.status).toBe(200);
    expect(stale.json.photo_path).toBeNull();

    const res = await call(recipePhoto, { as: ada, body: { recipe_id: recipe.id, expected_cover: "" } });
    expect(res.json).toMatchObject({ success: true, resolved_dish: "Eggs" });
    expect(res.json.photo_path).toMatch(new RegExp(`^recipe-photos/${recipe.id}/.+\\.png$`));
    expect((await prisma.recipe.findUniqueOrThrow({ where: { id: recipe.id } })).photoPaths).toEqual([res.json.photo_path]);
  });

  it("draws a meal photo for the cook with Pro; others can't", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    expect((await call(mealPhoto, { as: eve, body: { meal_id: meal.id } })).status).toBe(404);
    expect((await call(mealPhoto, { as: ada, body: { meal_id: meal.id } })).status).toBe(402);
    await pro(ada);
    const res = await call(mealPhoto, { as: ada, body: { meal_id: meal.id } });
    expect(res.status).toBe(200);
    expect(res.json.resolved_beverage).toBe("tea");
    expect((await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } })).photoPaths[0]).toBe(res.json.photo_path);
  });
});

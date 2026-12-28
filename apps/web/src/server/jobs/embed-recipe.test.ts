import { describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { recipeEmbeddingText, run } from "./embed-recipe";

const ai = vi.hoisted(() => ({ texts: [] as string[], fail: false }));
vi.mock("./recipe/embeddings", async (original) => ({
  ...(await original<typeof import("./recipe/embeddings")>()),
  embedTexts: vi.fn(async (input: string[]) => {
    if (ai.fail) throw new Error("rate limited");
    ai.texts.push(...input);
    return input.map(() => Array.from({ length: 1536 }, (_, i) => (i === 7 ? 1 : 0)));
  }),
}));

const embeddingOf = async (id: string) =>
  (await prisma.$queryRaw<{ e: string | null }[]>`select embedding::text as e from recipes where id = ${id}::uuid`)[0]?.e;

describe("embed-recipe", () => {
  it("builds the text from name, cuisine, taxonomy, ingredients and instructions", () => {
    const text = recipeEmbeddingText({
      name: "Chilli",
      cuisine: "mexican",
      recipeKind: { name: "Stew" },
      cookingMethod: { name: "Simmering" },
      ingredientGroups: [{ name: "Base", ingredients: [{ quantity: "1", measurement: "kg", ingredient: "beef" }, { ingredient: "beans" }] }],
      instructions: ["Brown.", "Simmer."],
    });
    expect(text).toBe("Chilli\nCuisine: mexican\nRecipe Kind: Stew\nCooking Method: Simmering\nIngredients: beef, beans\nInstructions: Brown. Simmer.");
  });

  it("writes the embedding and logs the generation", async () => {
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({
      data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup"), instructions: ["Boil."] },
    });
    await run({ recipeId: recipe.id });
    expect(await embeddingOf(recipe.id)).toMatch(/^\[0,0,0,0,0,0,0,1,0/);
    expect(ai.texts.at(-1)).toBe("Soup\nInstructions: Boil.");
    const log = await prisma.generationLog.findFirst({ where: { entityId: recipe.id, generationType: "recipe_embed" } });
    expect(log?.status).toBe("success");
  });

  it("skips a missing or deleted recipe, rejects bad data and throws on a failed call", async () => {
    const ada = await makeUser("Ada");
    const before = ai.texts.length;
    await run({ recipeId: "019400ab-0000-7000-8000-000000000000" });
    const gone = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Gone", normalizedName: unique("g"), isDeleted: true } });
    await run({ recipeId: gone.id });
    expect(ai.texts.length).toBe(before);
    await expect(run({ recipeId: "nope" })).rejects.toThrow();

    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Stew", normalizedName: unique("s") } });
    ai.fail = true;
    await expect(run({ recipeId: recipe.id })).rejects.toThrow("rate limited");
    ai.fail = false;
    expect(await embeddingOf(recipe.id)).toBeNull();
  });
});

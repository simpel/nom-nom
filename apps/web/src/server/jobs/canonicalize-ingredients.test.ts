import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { run } from "./canonicalize-ingredients";
import { toVector } from "./recipe/embeddings";

// One-hot vectors at random positions: unlike real (dense) embeddings, they only match each other.
const axis = () => 100 + Math.floor(Math.random() * 1400);
const oneHot = (i: number) => Array.from({ length: 1536 }, (_, j) => (j === i ? 1 : 0));

const ai = vi.hoisted(() => ({ reply: "{}", vectors: new Map<string, number[]>(), chats: 0 }));
vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(async (opts: { parse: (c: string) => unknown }) => {
    ai.chats++;
    return opts.parse(ai.reply);
  }),
}));
vi.mock("./recipe/embeddings", async (original) => ({
  ...(await original<typeof import("./recipe/embeddings")>()),
  embedTexts: vi.fn(async (input: string[]) => input.map((name) => ai.vectors.get(name) ?? oneHot(1535))),
}));
vi.mock("@/server/recipes/taxonomy", () => ({ resolveTaxonomyTerm: vi.fn(async () => null) }));

const madeNames: string[] = [];
afterAll(() => prisma.ingredientVocabulary.deleteMany({ where: { canonicalName: { in: madeNames } } }));

async function vocabulary(name: string, vector: number[]) {
  madeNames.push(name);
  const [row] = await prisma.$queryRaw<{ id: string }[]>`
    insert into ingredient_vocabulary (id, canonical_name, category, aliases, embedding)
    values (gen_random_uuid(), ${name}, 'spice', ${[name]}::text[], ${toVector(vector)}::vector) returning id`;
  return row.id;
}

describe("canonicalize-ingredients", () => {
  it("matches known ingredients by embedding, creates new ones and replaces the recipe's rows", async () => {
    const ada = await makeUser("Ada");
    const cinnamon = unique("cinnamon");
    const stick = unique("cinnamon stick");
    const chile = unique("guajillo chile");
    madeNames.push(stick, chile);
    const cinnamonAxis = axis();
    let chileAxis = axis();
    while (chileAxis === cinnamonAxis) chileAxis = axis();
    const cinnamonId = await vocabulary(cinnamon, oneHot(cinnamonAxis));
    ai.vectors.set(stick, oneHot(cinnamonAxis));
    ai.vectors.set(chile, oneHot(chileAxis));

    const recipe = await prisma.recipe.create({
      data: {
        ownerId: ada.id, name: "Mole", normalizedName: unique("m"),
        ingredientGroups: [{ name: null, ingredients: [{ ingredient: "kanelstång" }, { ingredient: "dried guajillo chiles" }, { ingredient: "salt" }] }],
      },
    });
    await prisma.recipeIngredientCanonical.create({ data: { recipeId: recipe.id, rawText: "old", canonicalIngredientId: cinnamonId } });

    ai.reply = JSON.stringify({
      items: [
        { raw_text: "kanelstång", canonical_name: stick, category: "spice" },
        { raw_text: "dried guajillo chiles", canonical_name: chile, category: "Produce" },
      ],
    });
    await run({ recipeId: recipe.id });

    const rows = await prisma.recipeIngredientCanonical.findMany({ where: { recipeId: recipe.id }, include: { canonicalIngredient: true } });
    expect(rows.map((r) => [r.rawText, r.canonicalIngredient.canonicalName]).sort()).toEqual([
      ["dried guajillo chiles", chile],
      ["kanelstång", cinnamon],
    ]);
    expect((await prisma.ingredientVocabulary.findUniqueOrThrow({ where: { id: cinnamonId } })).aliases).toEqual([cinnamon, stick]);
    const created = await prisma.ingredientVocabulary.findUniqueOrThrow({ where: { canonicalName: chile } });
    expect(created).toMatchObject({ category: "produce", categoryId: null, aliases: [chile] });

    // Running twice changes nothing: same rows, no duplicate alias.
    await run({ recipeId: recipe.id });
    expect(await prisma.recipeIngredientCanonical.count({ where: { recipeId: recipe.id } })).toBe(2);
    expect((await prisma.ingredientVocabulary.findUniqueOrThrow({ where: { id: cinnamonId } })).aliases).toEqual([cinnamon, stick]);
  });

  it("clears the rows of a recipe without ingredients and skips missing recipes", async () => {
    const ada = await makeUser("Ada");
    const vocab = await vocabulary(unique("saffron"), oneHot(axis()));
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Empty", normalizedName: unique("e") } });
    await prisma.recipeIngredientCanonical.create({ data: { recipeId: recipe.id, rawText: "saffron", canonicalIngredientId: vocab } });
    const chats = ai.chats;
    await run({ recipeId: recipe.id });
    await run({ recipeId: "019400ab-0000-7000-8000-000000000002" });
    expect(ai.chats).toBe(chats);
    expect(await prisma.recipeIngredientCanonical.count({ where: { recipeId: recipe.id } })).toBe(0);
  });
});

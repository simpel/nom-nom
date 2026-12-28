import { describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { numberedIngredients, run } from "./analyze-recipe-steps";

const chat = vi.hoisted(() => ({ reply: "{}", users: [] as string[], onCall: undefined as undefined | (() => Promise<void>) }));
vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(async (opts: { user: string; parse: (c: string) => unknown }) => {
    chat.users.push(opts.user);
    await chat.onCall?.();
    const parsed = opts.parse(chat.reply);
    if (parsed === null) throw new Error("unusable");
    return parsed;
  }),
}));

const groups = [
  { name: null, ingredients: [{ quantity: "400", measurement: "g", ingredient: "pasta" }] },
  { name: "Sauce", ingredients: [{ quantity: "", measurement: "", ingredient: "tomato" }, { quantity: "", measurement: "", ingredient: "garlic" }] },
];

async function recipe(instructions: string[]) {
  const ada = await makeUser("Ada");
  return prisma.recipe.create({ data: { ownerId: ada.id, name: "Pasta", normalizedName: unique("p"), ingredientGroups: groups, instructions } });
}

describe("analyze-recipe-steps", () => {
  it("numbers ingredients across groups", () => {
    expect(numberedIngredients(groups)).toBe("0. 400 g pasta\nSauce:\n1. tomato\n2. garlic");
  });

  it("saves one cleaned entry per step", async () => {
    const r = await recipe(["Boil the pasta.", " ", "Make the sauce.", "Serve."]);
    chat.reply = JSON.stringify({ steps: [{ minutes: 9.6, ingredients: [0, 0, 7] }, { minutes: 0, ingredients: [1, 2] }] });
    await run({ recipeId: r.id });
    const saved = await prisma.recipe.findUniqueOrThrow({ where: { id: r.id } });
    expect(saved.instructionDetails).toEqual([
      { minutes: 10, ingredients: [0] },
      { minutes: null, ingredients: [1, 2] },
      { minutes: null, ingredients: [] },
    ]);
    expect(chat.users.at(-1)).toContain("Steps:\n1. Boil the pasta.\n2. Make the sauce.\n3. Serve.");
  });

  it("clears details when the steps are gone, and skips missing recipes", async () => {
    const r = await recipe([]);
    await prisma.recipe.update({ where: { id: r.id }, data: { instructionDetails: [{ minutes: 5, ingredients: [] }] } });
    const calls = chat.users.length;
    await run({ recipeId: r.id });
    await run({ recipeId: "019400ab-0000-7000-8000-000000000001" });
    expect(chat.users.length).toBe(calls);
    expect((await prisma.recipe.findUniqueOrThrow({ where: { id: r.id } })).instructionDetails).toBeNull();
  });

  it("leaves a recipe whose steps changed while it ran, and throws on an unusable reply", async () => {
    const r = await recipe(["Boil."]);
    chat.reply = JSON.stringify({ steps: [{ minutes: 5, ingredients: [0] }] });
    chat.onCall = async () => {
      await prisma.recipe.update({ where: { id: r.id }, data: { instructions: ["Boil.", "Drain."] } });
    };
    await run({ recipeId: r.id });
    chat.onCall = undefined;
    expect((await prisma.recipe.findUniqueOrThrow({ where: { id: r.id } })).instructionDetails).toBeNull();

    chat.reply = "not json";
    await expect(run({ recipeId: r.id })).rejects.toThrow("unusable");
  });
});

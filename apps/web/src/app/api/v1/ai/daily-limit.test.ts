import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique, type TestUser } from "@/server/test/helpers";
import { chatJson, generateImage } from "@/server/recipes/ai-client";
import { POST as parse } from "./parse-recipe/route";
import { POST as mealPhoto } from "./generate-meal-photo/route";
import { POST as recipePhoto } from "./generate-recipe-photo/route";
import { GET as profiles } from "../profiles/route";
import { PATCH as patchMe } from "../me/route";

vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(),
  embed: vi.fn(async () => null),
  generateImage: vi.fn(async () => ({ bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), base64: "iVBORw==" })),
}));

const scan = (as: TestUser) => call(parse, { as, body: { images: [{ data: "aGk=" }] } });
const limit = (u: TestUser, usedAt: Date | null = null) =>
  prisma.profile.update({ where: { id: u.id }, data: { aiRecipeLimited: true, aiRecipeUsedAt: usedAt } });

describe("one AI recipe per day", () => {
  beforeEach(() => {
    vi.mocked(chatJson).mockReset();
    vi.mocked(chatJson).mockResolvedValue({ name: "Eggs", ingredient_groups: [], instructions: [] });
  });

  it("does not touch people without the limit", async () => {
    const ada = await makeUser("Ada");
    expect((await scan(ada)).status).toBe(200);
    expect((await scan(ada)).status).toBe(200);
  });

  it("stops a limited person's second scan before the model is called", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    expect((await scan(ada)).status).toBe(200);
    const calls = vi.mocked(chatJson).mock.calls.length;
    const second = await scan(ada);
    expect(second.status).toBe(429);
    expect(second.json.code).toBe("daily_limit");
    expect(vi.mocked(chatJson).mock.calls.length).toBe(calls);
  });

  it("lets only one of two scans at once through", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    const statuses = (await Promise.all([scan(ada), scan(ada)])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 429]);
  });

  it("allows a scan again the next day", async () => {
    const ada = await makeUser("Ada");
    await limit(ada, new Date(Date.now() - 86_400_000));
    expect((await scan(ada)).status).toBe(200);
  });

  it("does not count a failed scan", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    vi.mocked(chatJson).mockRejectedValueOnce(new Error("model down"));
    expect((await scan(ada)).status).toBe(500);
    expect((await scan(ada)).status).toBe(200);
  });

  it("is hidden from other people and can't be lifted by the person", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    await limit(ada);
    const seen = await call(profiles, { as: bob, query: { ids: ada.id } });
    const row = seen.json.find((p: { id: string }) => p.id === ada.id);
    expect(row).toBeTruthy();
    expect(row).not.toHaveProperty("ai_recipe_limited");
    expect(row).not.toHaveProperty("ai_recipe_used_at");
    expect(row).not.toHaveProperty("ai_photo_limited");
    expect(row).not.toHaveProperty("ai_photo_used_at");
    expect((await call(patchMe, { as: ada, method: "PATCH", body: { ai_recipe_limited: false } })).status).toBe(400);
  });
});

describe("one AI photo per day", () => {
  beforeEach(() => {
    vi.mocked(chatJson).mockReset();
    vi.mocked(chatJson).mockResolvedValue({ name: "Eggs", ingredient_groups: [], instructions: [] });
    vi.mocked(generateImage).mockClear();
  });

  async function cook(limited: boolean) {
    const ada = await makeUser("Ada");
    await prisma.profile.update({ where: { id: ada.id }, data: { subscriptionStatus: "active", aiPhotoLimited: limited } });
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Eggs", normalizedName: unique("e") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    return {
      ada,
      drawRecipe: () => call(recipePhoto, { as: ada, body: { recipe_id: recipe.id } }),
      drawMeal: () => call(mealPhoto, { as: ada, body: { meal_id: meal.id } }),
    };
  }

  it("does not touch people without the limit", async () => {
    const { drawRecipe, drawMeal } = await cook(false);
    expect([(await drawRecipe()).status, (await drawMeal()).status]).toEqual([200, 200]);
  });

  it("counts recipe and meal photos together, and apart from recipe scans", async () => {
    const { ada, drawRecipe, drawMeal } = await cook(true);
    expect((await drawRecipe()).status).toBe(200);
    const second = await drawMeal();
    expect(second.status).toBe(429);
    expect(second.json.code).toBe("daily_limit");
    expect(generateImage).toHaveBeenCalledTimes(1);
    await limit(ada);
    expect((await scan(ada)).status).toBe(200);
  });

  it("does not count a failed photo", async () => {
    const { drawRecipe, drawMeal } = await cook(true);
    vi.mocked(generateImage).mockRejectedValueOnce(new Error("model down"));
    expect((await drawMeal()).status).toBe(500);
    expect((await drawRecipe()).status).toBe(200);
  });
});

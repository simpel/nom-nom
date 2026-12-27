import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { getLatestMealPhotos } from "./landing-photos";
import { getLandingStats } from "./landing-stats";

const logs: string[] = [];
afterAll(async () => {
  await prisma.generationLog.deleteMany({ where: { id: { in: logs } } });
});

describe("getLandingStats", () => {
  it("counts meals, parties and ratings", async () => {
    const ada = await makeUser("Ada");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: ada.id, reaction: 3 } });
    const stats = await getLandingStats();
    expect(stats).not.toBeNull();
    expect(stats!.meals).toBeGreaterThanOrEqual(1);
    expect(stats!.ratings).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(stats!.parties)).toBe(true);
  });

  it("is null without a database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(await getLandingStats()).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("getLatestMealPhotos", () => {
  it("puts the newest generated meal photo on top, signed, with its verdict", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    const key = `meal-photos/${meal.id}/cover.jpg`;
    await prisma.meal.update({ where: { id: meal.id }, data: { photoPaths: [key] } });
    await prisma.mealRating.createMany({ data: [{ mealId: meal.id, raterId: ada.id, reaction: 5 }, { mealId: meal.id, raterId: bob.id, reaction: 4 }] });
    const log = await prisma.generationLog.create({ data: { generationType: "meal_photo", entityId: meal.id, status: "success" } });
    logs.push(log.id);

    const cards = await getLatestMealPhotos();
    expect(cards).toHaveLength(7);
    const top = cards[cards.length - 1];
    expect(top.src).toContain(key);
    expect(top.src).toContain("X-Amz-Signature");
    expect(top).toMatchObject({ verdict: "amazing", label: "Amazing" }); // mean 4.5 rounds to 5
  });
});

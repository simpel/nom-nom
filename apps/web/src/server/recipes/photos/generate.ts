import { prisma } from "@nom-nom/db";
import { hasPro, visibleMeals } from "@/server/api/access";
import { forbidden, notFound, paymentRequired } from "@/server/api/errors";
import type { Caller } from "@/server/api/handler";
import { putObject } from "@/server/api/storage";
import { touchParty } from "@/server/parties/party";
import { generateImage } from "../ai-client";
import { withDailyLimit } from "../daily-limit";
import { findOwned } from "../recipes";
import { asGroups } from "../text";
import { resolveRecipeBrief } from "./briefs";
import { detectImageFormat, mealPhotoPrompt, recipePhotoPrompt } from "./prompts";

/**
 * Ports of generate-recipe-photo (the app-invoked recipe mode) and
 * generate-meal-photo: only the row's owner, with Nom Nom Pro (402), and one
 * a day for people an admin limited (429 `daily_limit`). The
 * photo is drawn from the stored recipe, saved under the row's storage
 * prefix and put first in its photo_paths.
 */

export async function generateRecipePhoto(user: Caller, recipeId: string, expectedCover: string | null | undefined) {
  const recipe = await findOwned(user.id, recipeId);
  if (!(await hasPro(user.id))) throw paymentRequired();
  return withDailyLimit("photo", user.id, () => drawRecipePhoto(recipe, expectedCover));
}

async function drawRecipePhoto(recipe: Awaited<ReturnType<typeof findOwned>>, expectedCover: string | null | undefined) {
  const brief = await resolveRecipeBrief({
    name: recipe.name, cuisine: recipe.cuisine, groups: asGroups(recipe.ingredientGroups), instructions: recipe.instructions,
  });
  const prompt = recipePhotoPrompt(brief.dish, brief.elements, brief.garnish);
  const image = await generateImage("generate-recipe-photo", prompt, { type: "recipe_photo", entityId: recipe.id });

  // A photo the person added while this ran wins: attach only if the cover is still the one they had.
  const coverNow = async () => (await prisma.recipe.findUnique({ where: { id: recipe.id } }))?.photoPaths[0] ?? "";
  let photoPath: string | null = null;
  if (expectedCover === undefined || (await coverNow()) === (expectedCover ?? "")) {
    photoPath = await putObject("recipe-photos", recipe.id, image.bytes, detectImageFormat(image.bytes).contentType);
    await prisma.$transaction(async (tx) => {
      const current = await tx.recipe.findUniqueOrThrow({ where: { id: recipe.id } });
      await tx.recipe.update({ where: { id: recipe.id }, data: { photoPaths: [photoPath!, ...current.photoPaths] } });
    });
  }
  return {
    success: true,
    photo_path: photoPath,
    image_base64: image.base64,
    resolved_dish: brief.dish,
    resolved_elements: brief.elements,
    resolved_garnish: brief.garnish,
  };
}

const findMeal = (user: Caller, mealId: string) =>
  prisma.meal.findFirst({ where: { AND: [{ id: mealId }, visibleMeals(user.id)] }, include: { recipe: true } });

export async function generateMealPhoto(user: Caller, mealId: string) {
  const meal = await findMeal(user, mealId);
  if (!meal) throw notFound("That meal");
  if (meal.createdBy !== user.id) throw forbidden("Only the cook can add photos.");
  if (!(await hasPro(user.id))) throw paymentRequired();
  return withDailyLimit("photo", user.id, () => drawMealPhoto(meal));
}

async function drawMealPhoto(meal: NonNullable<Awaited<ReturnType<typeof findMeal>>>) {
  const brief = await resolveRecipeBrief({
    name: meal.title || meal.recipe.name,
    cuisine: meal.recipe.cuisine,
    groups: asGroups(meal.recipe.ingredientGroups),
    instructions: meal.recipe.instructions,
  });
  const prompt = mealPhotoPrompt(brief.dish, brief.elements, brief.garnish, brief.beverage);
  const image = await generateImage("generate-meal-photo", prompt, { type: "meal_photo", entityId: meal.id });

  const photoPath = await putObject("meal-photos", meal.id, image.bytes, detectImageFormat(image.bytes).contentType);
  await prisma.$transaction(async (tx) => {
    const current = await tx.meal.findUniqueOrThrow({ where: { id: meal.id }, include: { parties: true } });
    await tx.meal.update({ where: { id: meal.id }, data: { photoPaths: [photoPath, ...current.photoPaths] } });
    // touch_party_on_meal_change
    for (const link of current.parties) await touchParty(tx, link.partyId);
  });
  return {
    success: true,
    photo_path: photoPath,
    image_base64: image.base64,
    resolved_dish: brief.dish,
    resolved_elements: brief.elements,
    resolved_garnish: brief.garnish,
    resolved_beverage: brief.beverage,
  };
}

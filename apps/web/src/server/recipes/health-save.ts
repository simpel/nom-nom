import { prisma, type Prisma, type Recipe } from "@nom-nom/db";
import { enqueue } from "@/server/api/jobs";
import { categoryPhotosFor, syncCuisineCategories } from "./categories";
import type { analyzeHealth } from "./health";

type Health = Awaited<ReturnType<typeof analyzeHealth>>;

/**
 * Saves a health analysis on the recipe it was made from. The score is
 * derived from the stored recipe, so it is saved for any reader (the old
 * function saved it for any caller); the classification (kind, method,
 * cuisine) only changes when the owner asked.
 */
export async function saveHealth(recipe: Recipe, uid: string, result: Health): Promise<void> {
  const data: Prisma.RecipeUncheckedUpdateInput = {
    healthScore: result.health_score,
    healthVerdict: result.health_verdict,
    healthRationale: result.health_rationale,
    healthBreakdown: result.health_breakdown,
    canonicalIngredients: result.canonical_ingredients,
  };
  const owner = recipe.ownerId === uid;
  if (owner) {
    if (result.recipe_kind_id) data.recipeKindId = result.recipe_kind_id;
    if (result.cooking_method_id) data.cookingMethodId = result.cooking_method_id;
    if (result.cuisine_id) Object.assign(data, { cuisineId: result.cuisine_id, cuisine: result.cuisine });
  }
  const cuisineChanged = owner && result.cuisine_id != null && result.cuisine !== recipe.cuisine;
  const categories = await prisma.$transaction(async (tx) => {
    const updated = await tx.recipe.update({ where: { id: recipe.id }, data });
    return cuisineChanged ? syncCuisineCategories(tx, updated.cuisine) : [];
  });
  await categoryPhotosFor(categories);
  await enqueue("embed-recipe", { recipeId: recipe.id });
}

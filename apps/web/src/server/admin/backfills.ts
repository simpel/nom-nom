import { prisma } from "@nom-nom/db";
import { enqueue } from "@/server/api/jobs";
import { asGroups, flattenIngredients } from "@/server/recipes/text";
import { analyzeHealth } from "@/server/recipes/health";
import { saveHealth } from "@/server/recipes/health-save";

/**
 * Queues an embedding for up to 100 recipes that have none: the same
 * embed-recipe job the API queues when a recipe changes, so every embedding
 * is made from the same text. The worker does the work.
 */
export async function backfillRecipeEmbeddings() {
  const missing = await prisma.$queryRaw<{ id: string }[]>`
    select id from recipes where embedding is null and is_deleted = false limit 100`;
  if (!missing.length) return { updated: 0, queued: 0, message: "All recipes have embeddings" };
  for (const { id } of missing) await enqueue("embed-recipe", { recipeId: id });
  // `updated` kept for the admin UI, which reports it.
  return { updated: missing.length, queued: missing.length, message: `Queued ${missing.length} recipes for embedding` };
}

/**
 * Scores one recipe and saves the score and its classification (recipe kind,
 * cooking method, cuisine): the same code as POST /api/v1/ai/analyze-recipe-health,
 * run with the admin acting as the recipe's owner.
 */
async function analyzeRecipeHealth(recipeId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
  if (!recipe) return { ok: false, error: "Recipe not found" };
  const groups = asGroups(recipe.ingredientGroups);
  if (!flattenIngredients(groups).length) return { ok: false, error: `${recipe.name}: no ingredients to analyze` };
  try {
    const result = await analyzeHealth({ recipeId: recipe.id, name: recipe.name, groups, instructions: recipe.instructions });
    // saveHealth changes the classification only for the owner; ownerId may be null (owner deleted).
    await saveHealth(recipe, recipe.ownerId as string, result);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `${recipe.name}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export type HealthMode = { recipeId?: string; missingTaxonomy?: boolean };

/**
 * Runs the health analysis for one recipe, or for up to 50 without a health
 * score, or (missingTaxonomy) up to 50 without a recipe kind or cooking method.
 */
export async function backfillHealthScores({ recipeId, missingTaxonomy }: HealthMode) {
  const recipes = await prisma.recipe.findMany({
    where: recipeId ? { id: recipeId }
      : missingTaxonomy ? { OR: [{ recipeKindId: null }, { cookingMethodId: null }] }
      : { healthScore: null },
    select: { id: true },
    take: recipeId ? 1 : 50,
  });
  if (!recipes.length) {
    const message = recipeId ? "Recipe not found"
      : missingTaxonomy ? "All recipes are linked to taxonomy terms" : "All recipes have a health score";
    return { updated: 0, failed: 0, message };
  }
  let updated = 0, failed = 0;
  let lastError: string | undefined;
  for (const { id } of recipes) {
    const res = await analyzeRecipeHealth(id);
    if (res.ok) updated++;
    else {
      failed++;
      lastError = res.error;
    }
  }
  return { updated, failed, error: updated === 0 ? lastError : undefined };
}

/**
 * Queues ingredient canonicalisation for one recipe (always), or for up to 50
 * recipes with ingredients and no canonical lines yet. The worker runs it.
 */
export async function backfillIngredientVocabulary(recipeId?: string) {
  const recipes = await prisma.recipe.findMany({
    where: recipeId ? { id: recipeId } : { canonicalLines: { none: {} } },
    select: { id: true, ingredientGroups: true },
  });
  const pending = recipes.filter((r) => flattenIngredients(asGroups(r.ingredientGroups)).length > 0).slice(0, 50);
  if (!pending.length) {
    const message = recipeId ? "Recipe not found or has no ingredients" : "All recipes already canonicalized";
    return { queued: 0, message };
  }
  for (const r of pending) await enqueue("canonicalize-ingredients", { recipeId: r.id });
  return { queued: pending.length };
}

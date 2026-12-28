import { z } from "zod";
import { prisma } from "@nom-nom/db";
import { EMBEDDING_MODEL, logGeneration } from "@/server/api/openai";
import { asGroups, flattenIngredients } from "@/server/recipes/text";
import { embedTexts, toVector } from "./recipe/embeddings";

/**
 * Port of functions/embed-recipe: writes recipes.embedding from the recipe's
 * text (name, cuisine, recipe kind, cooking method, ingredients,
 * instructions). Queued when a recipe is created or its content changes.
 */

const data = z.object({ recipeId: z.uuid() });

const include = { recipeKind: { select: { name: true } }, cookingMethod: { select: { name: true } } } as const;

type EmbeddableRecipe = {
  name: string;
  cuisine: string | null;
  ingredientGroups: unknown;
  instructions: string[];
  recipeKind?: { name: string } | null;
  cookingMethod?: { name: string } | null;
};

/** The text a recipe is embedded from, in the old function's format. */
export function recipeEmbeddingText(r: EmbeddableRecipe): string {
  let text = r.name;
  if (r.cuisine) text += `\nCuisine: ${r.cuisine}`;
  if (r.recipeKind) text += `\nRecipe Kind: ${r.recipeKind.name}`;
  if (r.cookingMethod) text += `\nCooking Method: ${r.cookingMethod.name}`;
  const ingredients = flattenIngredients(asGroups(r.ingredientGroups)).map((i) => i.ingredient).filter(Boolean);
  if (ingredients.length) text += `\nIngredients: ${ingredients.join(", ")}`;
  if (r.instructions.length) text += `\nInstructions: ${r.instructions.join(" ")}`;
  return text;
}

/**
 * Embeds one recipe. False when it is gone or deleted, or changed while the
 * embedding was made (the job queued by that change writes the newer one).
 */
export async function embedRecipe(recipeId: string): Promise<boolean> {
  const recipe = await prisma.recipe.findUnique({ where: { id: recipeId }, include });
  if (!recipe || recipe.isDeleted) return false;

  const text = recipeEmbeddingText(recipe);
  const [embedding] = await logGeneration(
    { type: "recipe_embed", entityId: recipe.id, prompt: text, model: EMBEDDING_MODEL },
    () => embedTexts([text]),
  );

  const now = await prisma.recipe.findUnique({ where: { id: recipeId }, include });
  if (!now || now.isDeleted || recipeEmbeddingText(now) !== text) return false;
  await prisma.$executeRaw`update recipes set embedding = ${toVector(embedding)}::vector where id = ${recipeId}::uuid`;
  return true;
}

export async function run(input: Record<string, unknown>): Promise<void> {
  const { recipeId } = data.parse(input);
  await embedRecipe(recipeId);
}

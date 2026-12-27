import { z } from "zod";
import { route } from "@/server/api/handler";
import { badRequest } from "@/server/api/errors";
import { analyzeHealth } from "@/server/recipes/health";
import { saveHealth } from "@/server/recipes/health-save";
import { findReadable } from "@/server/recipes/recipes";
import { asGroups, flattenIngredients, ingredientGroupsSchema } from "@/server/recipes/text";

const body = z.object({
  recipe_id: z.uuid().optional(),
  name: z.string().max(200).optional(),
  ingredient_groups: ingredientGroupsSchema.optional(),
  instructions: z.array(z.string().max(5000)).max(200).optional(),
});

/**
 * Scores a recipe's healthiness (the analyze-recipe-health edge function).
 * With `recipe_id` the stored recipe is scored, not the body, and the result
 * is saved on it; without, the body is scored and nothing is saved.
 */
export const POST = route(async ({ user, body: read }) => {
  const input = await read(body);
  const recipe = input.recipe_id ? await findReadable(user.id, input.recipe_id) : null;
  const name = recipe?.name ?? input.name?.trim() ?? "";
  const groups = recipe ? asGroups(recipe.ingredientGroups) : (input.ingredient_groups ?? []);
  if (!name || flattenIngredients(groups).length === 0) throw badRequest("Recipe name and ingredients are required.");

  const result = await analyzeHealth({
    recipeId: recipe?.id,
    name,
    groups,
    instructions: recipe?.instructions ?? input.instructions ?? [],
  });
  if (recipe) await saveHealth(recipe, user.id, result);
  return Response.json(result);
});

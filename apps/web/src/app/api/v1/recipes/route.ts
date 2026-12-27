import { route } from "@/server/api/handler";
import { createRecipe, newRecipe } from "@/server/recipes/recipes";

/**
 * findOrCreateRecipe: the caller's recipe with this name (by normalised
 * name), else a new one owned by them. Replaces `from("recipes").insert`.
 */
export const POST = route(async ({ user, body }) => createRecipe(user.id, await body(newRecipe)));

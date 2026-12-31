import { route } from "@/server/api/handler";
import { withDailyRecipeLimit } from "@/server/recipes/daily-limit";
import { parseRecipe, parseRecipeBody } from "@/server/recipes/parse-recipe";

/**
 * Reads a recipe off one or more photos (`{ images: [{ data: base64, mime_type }] }`).
 * Replaces the parse-recipe edge function; it had no Pro check, and has none here.
 * 429 `daily_limit` when an admin limited the caller to one a day and it is used.
 */
export const POST = route(async ({ user, body }) => {
  const { images } = await body(parseRecipeBody);
  return Response.json(await withDailyRecipeLimit(user.id, () => parseRecipe(images)));
});

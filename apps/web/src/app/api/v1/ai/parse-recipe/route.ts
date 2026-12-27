import { route } from "@/server/api/handler";
import { parseRecipe, parseRecipeBody } from "@/server/recipes/parse-recipe";

/**
 * Reads a recipe off one or more photos (`{ images: [{ data: base64, mime_type }] }`).
 * Replaces the parse-recipe edge function; it had no Pro check, and has none here.
 */
export const POST = route(async ({ body }) => {
  const { images } = await body(parseRecipeBody);
  return Response.json(await parseRecipe(images));
});

import { z } from "zod";
import { route } from "@/server/api/handler";
import { generateRecipePhoto } from "@/server/recipes/photos/generate";

/**
 * `expected_cover` is the recipe's first photo when the app asked ("" for
 * none): the generated photo is attached only while it still is.
 */
const body = z.object({ recipe_id: z.uuid(), expected_cover: z.string().max(300).nullable().optional() });

/** An editorial photo of the caller's recipe (generate-recipe-photo, recipe mode). Owner with Pro. */
export const POST = route(async ({ user, body: read }) => {
  const { recipe_id, expected_cover } = await read(body);
  return Response.json(await generateRecipePhoto(user, recipe_id, expected_cover));
});

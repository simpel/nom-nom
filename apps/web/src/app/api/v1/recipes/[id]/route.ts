import { route } from "@/server/api/handler";
import { deleteRecipe, pathId, findOwned, findReadable, recipePatch, updateRecipe } from "@/server/recipes/recipes";

type Params = { id: string };

/** One recipe the caller may read (recipes_select), e.g. one behind a meal they were invited to. */
export const GET = route<Params>(async ({ user, params }) => findReadable(user.id, pathId(params)));

/** Rename, edit content, photos or visibility (recipes_update_own). */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const recipe = await findOwned(user.id, pathId(params));
  return updateRecipe(recipe, await body(recipePatch));
});

/** Delete (recipes_delete_own): hidden when meals use it, removed otherwise. */
export const DELETE = route<Params>(async ({ user, params }) => {
  await deleteRecipe(await findOwned(user.id, pathId(params)));
  return null;
});

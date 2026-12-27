import { idParam, prisma, route } from "@/server/api/handler";

/**
 * Unfavourite: `id` is the recipe's id (the app deletes by recipe_id and its
 * own user_id, recipe_favorites_delete). Idempotent.
 */
export const DELETE = route<{ id: string }>(async ({ user, params }) => {
  const { id } = idParam.parse(params);
  await prisma.recipeFavorite.deleteMany({ where: { recipeId: id, userId: user.id } });
  return null;
});

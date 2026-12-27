import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { readableRecipes } from "@/server/api/access";
import { notify } from "@/server/api/notify";

/** The caller's favourites (recipe_favorites_select: own rows only). */
export const GET = route(async ({ user }) => prisma.recipeFavorite.findMany({ where: { userId: user.id } }));

const body = z.object({ recipe_id: z.uuid() });

/**
 * Favourite a recipe the caller can read (recipe_favorites_insert), and tell
 * its owner (notify_recipe_favorited) in the same transaction.
 */
export const POST = route(async ({ user, body: read }) => {
  const { recipe_id } = await read(body);
  const recipe = await prisma.recipe.findFirst({ where: { AND: [{ id: recipe_id }, readableRecipes(user.id)] } });
  if (!recipe) throw notFound("That recipe");

  return prisma.$transaction(async (tx) => {
    const favorite = await tx.recipeFavorite.create({ data: { recipeId: recipe.id, userId: user.id } });
    if (recipe.ownerId && recipe.ownerId !== user.id) {
      const liker = await tx.profile.findUnique({ where: { id: user.id } });
      const name = liker?.displayName.trim() || `${liker?.firstName ?? ""} ${liker?.lastName ?? ""}`.trim() || "Someone";
      await notify(tx, {
        userId: recipe.ownerId,
        actorId: user.id,
        kind: "recipe_liked",
        title: "New like",
        body: `${name} liked ${recipe.name || "your recipe"}.`,
        recipeId: recipe.id,
      });
    }
    return favorite;
  });
});

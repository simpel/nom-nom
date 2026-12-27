import { hideEmailMatches } from "@/server/api/invite-privacy";
import { prisma, route } from "@/server/api/handler";
import { memberOf, readableRecipes } from "@/server/api/access";
import { badRequest, forbidden } from "@/server/api/errors";
import { readProfiles } from "@/server/api/profiles";
import { deleteObject, deletePrefix, keysBelongTo } from "@/server/api/storage";
import { ownMealOr4xx, visibleMealOr404 } from "@/server/meals/guards";
import { mealPatch, toDay } from "@/server/meals/schemas";
import { touchMealParties } from "@/server/meals/side-effects";

type Params = { id: string };

/**
 * One meal with what the app shows beside it (FoodStore.fetchMealIfMissing):
 * its recipe (when readable), ratings, the invites the caller is party to,
 * the parties it was served to, and the profiles those mention.
 */
export const GET = route<Params>(async ({ user, params }) => {
  const uid = user.id;
  const meal = await visibleMealOr404(uid, params.id);
  const [recipe, ratings, invites, mealParties] = await Promise.all([
    prisma.recipe.findFirst({ where: { AND: [{ id: meal.recipeId }, readableRecipes(uid)] } }),
    prisma.mealRating.findMany({ where: { mealId: meal.id }, orderBy: { createdAt: "asc" } }),
    prisma.mealInvite
      .findMany({ where: { mealId: meal.id, OR: [{ inviterId: uid }, { inviteeId: uid }] } })
      .then((rows) => hideEmailMatches(rows, uid)),
    prisma.mealParty.findMany({
      where: {
        mealId: meal.id,
        OR: [{ party: memberOf(uid) }, { meal: { createdBy: uid } }, { party: { isPublic: true } }],
      },
    }),
  ]);
  const people = [uid, meal.createdBy, recipe?.ownerId, ...ratings.map((r) => r.raterId)];
  invites.forEach((i) => people.push(i.inviterId, i.inviteeId));
  const profiles = await readProfiles(uid, people.filter((p): p is string => !!p));
  return { meal, recipe, ratings, invites, mealParties, profiles };
});

/**
 * Edits a meal (FoodStore.save / saveChefDetails / applyPhotos): the cook only.
 * Photo keys must live under meal-photos/<id>/; keys dropped from
 * `photo_paths` are deleted from storage. Touches the meal's parties.
 */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const input = await body(mealPatch);
  const meal = await ownMealOr4xx(user.id, params.id);

  if (input.recipe_id && input.recipe_id !== meal.recipeId) {
    const recipe = await prisma.recipe.findUnique({ where: { id: input.recipe_id }, select: { ownerId: true } });
    if (!recipe || recipe.ownerId !== user.id) throw forbidden("Log meals of your own recipes.");
  }
  let photoPaths: string[] | undefined;
  if (input.photo_paths) {
    photoPaths = [...new Set(input.photo_paths)];
    if (!keysBelongTo(photoPaths, "meal-photos", meal.id)) throw badRequest("Those photos don't belong to this meal.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.meal.update({
      where: { id: meal.id },
      data: {
        recipeId: input.recipe_id,
        title: input.title,
        eatenOn: input.eaten_on ? toDay(input.eaten_on) : undefined,
        notes: input.notes,
        photoPaths,
        effort: input.effort,
        repeatDesire: input.repeat_desire,
      },
    });
    await touchMealParties(tx, meal.id);
    return row;
  });

  if (photoPaths) {
    const removed = meal.photoPaths.filter((key) => !photoPaths.includes(key));
    await Promise.all(removed.map((key) => deleteObject(key).catch((e) => console.error("[meals] photo delete", key, e))));
  }
  return updated;
});

/** Deletes a meal (FoodStore.delete(meal:)): the cook only. Its ratings, invites and photos go with it. */
export const DELETE = route<Params>(async ({ user, params }) => {
  const meal = await ownMealOr4xx(user.id, params.id);
  await prisma.$transaction(async (tx) => {
    // Before the delete: the meal_parties rows cascade away with the meal.
    await touchMealParties(tx, meal.id);
    await tx.meal.delete({ where: { id: meal.id } });
  });
  await deletePrefix("meal-photos", meal.id).catch((e) => console.error("[meals] photo cleanup", meal.id, e));
});

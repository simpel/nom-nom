import { prisma, route } from "@/server/api/handler";
import { saveOwnRating } from "@/server/meals/ratings";
import { ratingPut } from "@/server/meals/schemas";

/**
 * Saves the caller's own rating of a meal, creating or replacing it
 * (FoodStore.saveMyRating: `meal_ratings` insert or update, then the invite
 * set to accepted). Every answer is sent, so a cleared answer clears its
 * column. Returns `{ rating, invite }`, `invite` being the one it accepted.
 */
export const PUT = route(async ({ user, body }) => {
  const { meal_id, ...answers } = await body(ratingPut);
  const existing = await prisma.mealRating.findFirst({ where: { mealId: meal_id, raterId: user.id } });
  return saveOwnRating(user.id, meal_id, answers, existing ?? undefined);
});

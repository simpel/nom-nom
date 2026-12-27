import { prisma, type MealRating } from "@nom-nom/db";
import { canSeeMeal, rateableMeals } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";
import { ratingScore, type RatingAnswers } from "./score";
import { notifyRating, touchMealParties } from "./side-effects";

export type Answers = RatingAnswers & { note: string | null };

/**
 * Writes the caller's own rating of a meal, with every side effect the old
 * triggers had, in one transaction:
 * - meal_ratings_insert / _update: only your own row (rater_id = you, no
 *   eater), and only on a meal you may rate (can_rate_meal);
 * - meal_ratings_set_score: the score is computed here, never sent;
 * - notify_rating: the cook hears about a new rating or a changed verdict;
 * - touch_party_on_rating_change;
 * - and (FoodStore.saveMyRating) the caller's invite to the meal is accepted.
 */
export async function saveOwnRating(uid: string, mealId: string, answers: Answers, existing?: MealRating) {
  const rateable = await prisma.meal.count({ where: { AND: [{ id: mealId }, rateableMeals(uid)] } });
  if (!rateable) {
    if (await canSeeMeal(uid, mealId)) throw forbidden("Only people at the table can rate this meal.");
    throw notFound("That meal");
  }

  return prisma.$transaction(async (tx) => {
    const score = await ratingScore(tx, answers);
    const data = { ...answers, tags: [...new Set(answers.tags)], score };
    const rating = existing
      ? await tx.mealRating.update({ where: { id: existing.id }, data })
      : await tx.mealRating.create({ data: { ...data, mealId, raterId: uid } });

    // notify_rating fired on insert and on an update of the verdict.
    if (!existing || existing.reaction !== rating.reaction) await notifyRating(tx, mealId, uid);
    await touchMealParties(tx, mealId);

    const invite = await tx.mealInvite.findFirst({ where: { mealId, inviteeId: uid, status: { not: "accepted" } } });
    const accepted = invite
      ? await tx.mealInvite.update({ where: { id: invite.id }, data: { status: "accepted", respondedAt: new Date() } })
      : null;
    return { rating, invite: accepted };
  });
}

/** The caller's own rating by id: 404 when they can't see it, 403 when it is someone else's. */
export async function ownRatingOr4xx(uid: string, ratingId: string): Promise<MealRating> {
  const rating = await prisma.mealRating.findUnique({ where: { id: ratingId } });
  if (!rating || !(await canSeeMeal(uid, rating.mealId))) throw notFound("That rating");
  if (rating.raterId !== uid) throw forbidden("You can only change your own rating.");
  return rating;
}

import { prisma, route } from "@/server/api/handler";
import { ownRatingOr4xx, saveOwnRating } from "@/server/meals/ratings";
import { ratingPatch } from "@/server/meals/schemas";
import { touchMealParties } from "@/server/meals/side-effects";

type Params = { id: string };

/** Changes some answers of the caller's own rating; the rest stay. Returns `{ rating, invite }`. */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const input = await body(ratingPatch);
  const rating = await ownRatingOr4xx(user.id, params.id);
  return saveOwnRating(
    user.id,
    rating.mealId,
    {
      reaction: input.reaction ?? rating.reaction,
      tags: input.tags ?? rating.tags,
      plate: input.plate !== undefined ? input.plate : rating.plate,
      again: input.again !== undefined ? input.again : rating.again,
      note: input.note !== undefined ? input.note : rating.note,
    },
    rating,
  );
});

/** Removes the caller's own rating (meal_ratings_delete). Touches the meal's parties. */
export const DELETE = route<Params>(async ({ user, params }) => {
  const rating = await ownRatingOr4xx(user.id, params.id);
  await prisma.$transaction(async (tx) => {
    await tx.mealRating.delete({ where: { id: rating.id } });
    await touchMealParties(tx, rating.mealId);
  });
});

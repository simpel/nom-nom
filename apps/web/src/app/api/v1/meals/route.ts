import { prisma, route } from "@/server/api/handler";
import { badRequest, forbidden } from "@/server/api/errors";
import { newMeal, toDay } from "@/server/meals/schemas";

/**
 * Logs a meal (FoodStore.save, new meal: `meals` insert). meals_insert_own:
 * the caller is the cook and the recipe must be theirs. Photos are uploaded
 * after the meal exists (POST /api/v1/files under meal-photos/<id>) and set
 * with PATCH, so `photo_paths` here must be empty.
 */
export const POST = route(async ({ user, body }) => {
  const input = await body(newMeal);
  const recipe = await prisma.recipe.findUnique({ where: { id: input.recipe_id }, select: { ownerId: true } });
  if (!recipe || recipe.ownerId !== user.id) throw forbidden("Log meals of your own recipes.");

  if (input.photo_paths?.length) throw badRequest("Upload the meal's photos after creating it, then PATCH photo_paths.");

  return prisma.meal.create({
    data: {
      recipeId: input.recipe_id,
      createdBy: user.id,
      title: input.title ?? null,
      eatenOn: input.eaten_on ? toDay(input.eaten_on) : undefined,
      notes: input.notes ?? "",
      effort: input.effort ?? null,
      repeatDesire: input.repeat_desire ?? null,
    },
  });
});

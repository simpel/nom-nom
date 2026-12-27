import { prisma, type Prisma, type PrismaClient } from "@nom-nom/db";
import { mealsInMyParties, visibleMeals } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";

type Db = PrismaClient | Prisma.TransactionClient;

/** The meal if the caller may see it (is_meal_participant), else 404. */
export async function visibleMealOr404(uid: string, mealId: string, db: Db = prisma) {
  const meal = await db.meal.findFirst({ where: { AND: [{ id: mealId }, visibleMeals(uid)] } });
  if (!meal) throw notFound("That meal");
  return meal;
}

/** The meal if the caller cooked it (meals_update_own / meals_delete_own): 404 when unseen, 403 when only seen. */
export async function ownMealOr4xx(uid: string, mealId: string, db: Db = prisma) {
  const meal = await visibleMealOr404(uid, mealId, db);
  if (meal.createdBy !== uid) throw forbidden("Only the cook can change this meal.");
  return meal;
}

/**
 * Who may ask people to rate a meal, and remind them (meal_invites_insert,
 * remind_meal_invite): the cook, or anyone sharing a party the meal was served to.
 */
export async function canAskToRate(uid: string, mealId: string, db: Db = prisma): Promise<boolean> {
  const count = await db.meal.count({
    where: { AND: [{ id: mealId }, { OR: [{ createdBy: uid }, mealsInMyParties(uid)] }] },
  });
  return count > 0;
}

/** A meal invite the caller is party to (meal_invites_select: inviter or invitee), else 404. */
export async function visibleInviteOr404(uid: string, inviteId: string, db: Db = prisma) {
  const invite = await db.mealInvite.findFirst({
    where: { id: inviteId, OR: [{ inviterId: uid }, { inviteeId: uid }] },
  });
  if (!invite) throw notFound("That invite");
  return invite;
}

/** The meal's recipe name, for messages. */
export async function recipeNameOf(db: Db, mealId: string): Promise<string | null> {
  const meal = await db.meal.findUnique({ where: { id: mealId }, select: { recipe: { select: { name: true } } } });
  return meal?.recipe.name ?? null;
}

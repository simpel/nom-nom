import type { Prisma, PrismaClient } from "@nom-nom/db";
import { displayName, notify } from "@/server/api/notify";
import { recipeNameOf } from "./guards";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Bumps `updated_at` on every party a meal was served to (the old
 * touch_party_on_meal_change / touch_party_on_rating_change triggers), so
 * party lists sort by latest activity.
 */
export async function touchMealParties(db: Db, mealId: string): Promise<void> {
  const rows = await db.mealParty.findMany({ where: { mealId }, select: { partyId: true } });
  await touchParties(db, rows.map((r) => r.partyId));
}

/** touch_party_updated_at for meal_parties inserts and deletes. */
export async function touchParties(db: Db, partyIds: string[]): Promise<void> {
  if (!partyIds.length) return;
  await db.party.updateMany({ where: { id: { in: partyIds } }, data: { updatedAt: new Date() } });
}

/** notify_rating: tells the cook someone rated their meal (not when they rated it themself). */
export async function notifyRating(db: Db, mealId: string, raterId: string): Promise<void> {
  const meal = await db.meal.findUnique({ where: { id: mealId }, select: { createdBy: true } });
  if (!meal?.createdBy) return;
  const [who, recipe] = await Promise.all([displayName(db, raterId), recipeNameOf(db, mealId)]);
  await notify(db, {
    userId: meal.createdBy,
    actorId: raterId,
    kind: "rating_received",
    title: "New rating",
    body: `${who} rated ${recipe ?? "a meal"}.`,
    mealId,
  });
}

/** notify_invitee / remind_meal_invite: a rating_request in the invitee's inbox. */
export async function notifyInvitee(
  db: Db,
  invite: { mealId: string; inviteeId: string | null; inviterId: string | null },
  title = "How was it?",
): Promise<void> {
  if (!invite.inviteeId) return;
  const recipe = await recipeNameOf(db, invite.mealId);
  await notify(db, {
    userId: invite.inviteeId,
    actorId: invite.inviterId,
    kind: "rating_request",
    title,
    body: `${recipe ?? "A meal"} is waiting for your rating.`,
    mealId: invite.mealId,
  });
}

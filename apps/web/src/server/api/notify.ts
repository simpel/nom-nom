import type { NotificationKind, Prisma, PrismaClient } from "@nom-nom/db";
import { enqueue } from "./jobs";

type Db = PrismaClient | Prisma.TransactionClient;

export type NewNotification = {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  mealId?: string | null;
  partyId?: string | null;
  recipeId?: string | null;
};

/**
 * Adds an inbox notification and queues its push (the old notify_* triggers
 * plus notify_push_on_notification). Skips a notification to the actor
 * themself: pass `actorId` and it is dropped when it equals `userId`.
 */
export async function notify(db: Db, note: NewNotification & { actorId?: string | null }): Promise<void> {
  const { actorId, ...data } = note;
  if (actorId && actorId === data.userId) return;
  const row = await db.notification.create({ data });
  await enqueue("push-notification", { notificationId: row.id });
}

/** Display name for messages: the profile's name, else "Someone". */
export async function displayName(db: Db, userId: string | null | undefined): Promise<string> {
  if (!userId) return "Someone";
  const profile = await db.profile.findUnique({ where: { id: userId }, select: { displayName: true } });
  return profile?.displayName?.trim() || "Someone";
}

import { z } from "zod";
import { prisma, type Notification, type NotificationKind, type Profile } from "@nom-nom/db";
import { apnsConfig } from "./push/apns";
import { deliver } from "./push/deliver";
import { emailsKind, sendNotificationEmail } from "./push/notification-email";

const data = z.object({ notificationId: z.uuid() });

type Prefs = Pick<
  Profile,
  "notifyMealInvite" | "notifyMealRating" | "notifyPartyInvite" | "notifyPartyActivity" | "notifyRecipeLike" | "notifyViaPush" | "notifyViaEmail"
>;

// kind -> the profile switch that turns this event off entirely (as in the old notify-invitees function).
const KIND_PREF: Record<NotificationKind, Exclude<keyof Prefs, "notifyViaPush" | "notifyViaEmail">> = {
  rating_request: "notifyMealInvite",
  rating_received: "notifyMealRating",
  party_invite: "notifyPartyInvite",
  party_joined: "notifyPartyActivity",
  party_followed: "notifyPartyActivity",
  recipe_liked: "notifyRecipeLike",
};

/** Push is wanted when the event's switch is on and the push channel is on. */
export function wantsPush(kind: NotificationKind, prefs: Prefs): boolean {
  return prefs[KIND_PREF[kind]] && prefs.notifyViaPush;
}

/** Email: the event's switch, the email channel, and a kind no invite email covers. */
export function wantsEmail(kind: NotificationKind, prefs: Prefs): boolean {
  return prefs[KIND_PREF[kind]] && prefs.notifyViaEmail && emailsKind(kind);
}

/**
 * What the app reads: aps.alert for the banner, and `mealId` in userInfo to
 * open the meal (NotificationManager.didReceive). `kind`, `partyId` and
 * `recipeId` ride along as before.
 */
export function pushPayload(note: Pick<Notification, "kind" | "title" | "body" | "mealId" | "partyId" | "recipeId">) {
  return {
    aps: {
      alert: { title: note.title, body: note.body },
      sound: "default",
      "thread-id": note.mealId ?? note.partyId ?? note.recipeId ?? undefined,
    },
    kind: note.kind,
    mealId: note.mealId,
    partyId: note.partyId,
    recipeId: note.recipeId,
  };
}

/**
 * Sends a notification's push to every device of its user (the old
 * notify_push_on_notification trigger and notify-invitees), and emails the
 * kinds that have no other email to users with email notifications on.
 * Both are tried; a retryable failure in either throws afterwards (Resend's
 * idempotency key and the APNs collapse id keep a retry from doubling up).
 * Without APNs settings the push is logged and skipped, an error in production.
 */
export async function run(input: Record<string, unknown>): Promise<void> {
  const { notificationId } = data.parse(input);
  const note = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: {
      user: {
        select: {
          notifyMealInvite: true,
          notifyMealRating: true,
          notifyPartyInvite: true,
          notifyPartyActivity: true,
          notifyRecipeLike: true,
          notifyViaPush: true,
          notifyViaEmail: true,
          user: { select: { email: true } },
          deviceTokens: { select: { apnsToken: true, environment: true } },
        },
      },
    },
  });
  // Gone, or already seen in the inbox before a retry got to it.
  if (!note || note.readAt) return;
  const { user, ...row } = note;

  const results = await Promise.allSettled([
    wantsEmail(note.kind, user) && user.user.email ? sendNotificationEmail(row, user.user.email) : undefined,
    wantsPush(note.kind, user) ? push(row, user.deviceTokens) : undefined,
  ]);
  const failed = results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
  if (failed.length) throw new Error(failed.join("; "));
}

async function push(note: Notification, devices: Parameters<typeof deliver>[1]): Promise<void> {
  if (!devices.length) return;
  const config = apnsConfig();
  if (!config) {
    if (process.env.NODE_ENV === "production") console.error(`[push] APNS_* is not set; push for notification ${note.id} not sent.`);
    else console.log(`[push] APNs not configured; would push "${note.title}" to ${devices.length} device(s).`);
    return;
  }
  await deliver(config, devices, { payload: pushPayload(note), collapseId: note.id });
}

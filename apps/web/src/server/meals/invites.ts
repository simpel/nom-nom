import { prisma, type MealInvite } from "@nom-nom/db";
import type { Caller } from "@/server/api/handler";
import { badRequest, forbidden, notFound } from "@/server/api/errors";
import { enqueue } from "@/server/api/jobs";
import { canAskToRate, visibleMealOr404 } from "./guards";
import { notifyInvitee } from "./side-effects";

const REMIND_EVERY_MS = 24 * 60 * 60 * 1000;

/**
 * Asks someone to rate a meal, by account or by email (FoodStore.invite /
 * askToRate). meal_invites_insert: the cook or anyone sharing the meal's
 * party. link_invitee_by_email: an email that already has an account is
 * linked to it. notify_invitee files the rating_request; the invite email
 * (send-invite-email) is queued as `notify-invitees`.
 */
export async function createMealInvite(
  user: Caller,
  input: { meal_id: string; invitee_id?: string; invitee_email?: string },
): Promise<MealInvite> {
  await visibleMealOr404(user.id, input.meal_id);
  if (!(await canAskToRate(user.id, input.meal_id))) throw forbidden("Only the cook or the meal's party can ask people to rate it.");

  const email = input.invitee_email ?? null;
  let inviteeId = input.invitee_id ?? null;
  if (!inviteeId && email) {
    const account = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    inviteeId = account?.id ?? null;
  }
  if (inviteeId === user.id || email === user.email) throw badRequest("You cannot invite yourself.", "self_invite");

  const invite = await prisma.$transaction(async (tx) => {
    const row = await tx.mealInvite.create({
      data: { mealId: input.meal_id, inviterId: user.id, inviteeId, inviteeEmail: email },
    });
    await notifyInvitee(tx, row);
    return row;
  });
  await enqueue("notify-invitees", { mealId: invite.mealId, mealInviteId: invite.id });
  return invite;
}

/** remind_meal_invite: one nudge a day per pending, unrated invite. */
export async function remindMealInvite(user: Caller, inviteId: string): Promise<MealInvite | Response> {
  return prisma.$transaction(async (tx) => {
    // FOR UPDATE: two reminders at once must not both pass the one-a-day check.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM meal_invites WHERE id = ${inviteId}::uuid FOR UPDATE`;
    const invite = locked.length ? await tx.mealInvite.findUnique({ where: { id: inviteId } }) : null;
    if (!invite) throw notFound("That invite");

    if (!(await canAskToRate(user.id, invite.mealId, tx))) {
      if (invite.inviterId === user.id || invite.inviteeId === user.id) throw forbidden();
      throw notFound("That invite");
    }
    if (!invite.inviteeId || invite.status !== "pending") throw badRequest("Nothing to remind.", "nothing_to_remind");
    const rated = await tx.mealRating.count({ where: { mealId: invite.mealId, raterId: invite.inviteeId } });
    if (rated) throw badRequest("They already rated it.", "already_rated");

    const next = new Date((invite.remindedAt ?? invite.createdAt).getTime() + REMIND_EVERY_MS);
    if (Date.now() < next.getTime()) {
      return Response.json(
        { error: "You can send one reminder a day.", code: "reminded_too_recently", next_reminder_at: next.toISOString() },
        { status: 429 },
      );
    }

    const updated = await tx.mealInvite.update({
      where: { id: invite.id },
      data: { remindedAt: new Date(), remindCount: { increment: 1 } },
    });
    await notifyInvitee(tx, { ...updated, inviterId: user.id }, "Still waiting on you");
    return updated;
  });
}

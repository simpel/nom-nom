import { z } from "zod";
import { prisma } from "@nom-nom/db";
import { Resend } from "resend";
import { emailSender } from "@/lib/email-sender";
import { mealInviteEmail } from "./meal-invite-email-template";

const data = z.object({ mealId: z.uuid(), mealInviteId: z.uuid() });

/**
 * Emails a "rate this meal" invite (the meal half of the old send-invite-email
 * function). An address without an account always gets it; an account holder
 * only with email notifications and meal invites on. Skips an invite that is
 * gone or no longer pending.
 *
 * meal_invites has no "emailed" column, so a retry is kept from sending twice
 * by Resend's idempotency key (one per invite, honoured for 24 hours, far
 * longer than pg-boss' retries take).
 */
export async function run(input: Record<string, unknown>): Promise<void> {
  const { mealId, mealInviteId } = data.parse(input);
  const invite = await prisma.mealInvite.findUnique({
    where: { id: mealInviteId },
    include: {
      meal: { select: { recipe: { select: { name: true } } } },
      inviter: { select: { firstName: true, lastName: true, displayName: true } },
      invitee: { select: { notifyViaEmail: true, notifyMealInvite: true, user: { select: { email: true } } } },
    },
  });
  if (!invite || invite.mealId !== mealId || invite.status !== "pending") return;

  const email = (invite.invitee?.user.email ?? invite.inviteeEmail ?? "").trim().toLowerCase();
  if (!email) return;

  // An address-only invite may belong to an account made since; its settings apply then too.
  const account =
    invite.invitee ??
    (await prisma.profile.findFirst({
      where: { user: { email: { equals: email, mode: "insensitive" } } },
      select: { notifyViaEmail: true, notifyMealInvite: true },
    }));
  if (account && !(account.notifyViaEmail && account.notifyMealInvite)) return;

  const inviter = invite.inviter;
  const inviterName = inviter?.firstName
    ? `${inviter.firstName} ${inviter.lastName}`.trim()
    : inviter?.displayName?.trim() || "Someone";
  const message = mealInviteEmail({
    inviterName,
    recipeName: invite.meal.recipe.name || "a delicious meal",
    inviteeEmail: email,
    isExistingUser: Boolean(account),
    // /invite is the path the universal-link config and the web landing page serve.
    actionUrl: `https://www.nomnom.casa/invite?meal_id=${invite.mealId}`,
  });

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      console.error("[meals] RESEND_API_KEY is not set; meal invite email not sent.");
      return;
    }
    console.log(`[meals] meal invite email to ${email}: ${message.subject}`);
    return;
  }

  const { error } = await new Resend(key).emails.send(
    { ...emailSender(), to: email, ...message },
    { idempotencyKey: `meal-invite/${invite.id}` },
  );
  if (!error) return;
  // Rate limits, outages and network failures are worth a retry; a bad address is not.
  if (error.statusCode === null || error.statusCode === 429 || error.statusCode >= 500) {
    throw new Error(`meal invite email failed: ${error.message}`);
  }
  console.error(`[meals] meal invite email to ${email} failed: ${error.message}`);
}

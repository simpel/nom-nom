import { prisma, type PartyInvite } from "@nom-nom/db";
import { Resend } from "resend";
import { emailSender } from "@/lib/email-sender";
import { partyInviteEmail } from "./invite-email-template";

export type InviteEmailResult =
  | { sent: true; email: string; id?: string }
  | { sent: false; email?: string; reason: "opted_out" | "no_address" | "logged" | "not_configured" | "failed" };

/**
 * Emails a party invite through Resend (the old send-invite-email function).
 * An invitee with an account gets it only with email notifications on and
 * party invites on; an address without an account always gets it. Without
 * RESEND_API_KEY outside production the email is logged instead.
 */
export async function sendPartyInviteEmail(invite: PartyInvite): Promise<InviteEmailResult> {
  const [party, inviter, invitee] = await Promise.all([
    prisma.party.findUnique({ where: { id: invite.partyId }, select: { name: true, inviteCode: true } }),
    invite.inviterId
      ? prisma.profile.findUnique({ where: { id: invite.inviterId }, select: { firstName: true, lastName: true, displayName: true } })
      : null,
    invite.inviteeId
      ? prisma.user.findUnique({
          where: { id: invite.inviteeId },
          select: { email: true, profile: { select: { notifyViaEmail: true, notifyPartyInvite: true } } },
        })
      : null,
  ]);

  const email = (invitee?.email ?? invite.inviteeEmail ?? "").trim().toLowerCase();
  if (!email) return { sent: false, reason: "no_address" };
  if (invitee?.profile && !(invitee.profile.notifyViaEmail && invitee.profile.notifyPartyInvite)) {
    return { sent: false, email, reason: "opted_out" };
  }

  const inviterName = inviter?.firstName
    ? `${inviter.firstName} ${inviter.lastName}`.trim()
    : inviter?.displayName?.trim() || "Someone";
  const message = partyInviteEmail({
    inviterName,
    partyName: party?.name || "a dinner party",
    inviteeEmail: email,
    isExistingUser: Boolean(invitee),
    // /invite is the path the universal-link config and the web landing page serve.
    // The code, not the id: a private party only takes join requests by its code.
    actionUrl: party?.inviteCode
      ? `https://www.nomnom.casa/invite?code=${encodeURIComponent(party.inviteCode)}`
      : `https://www.nomnom.casa/invite?party_id=${invite.partyId}`,
  });

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      console.error("[parties] RESEND_API_KEY is not set; party invite email not sent.");
      return { sent: false, email, reason: "not_configured" };
    }
    console.log(`[parties] party invite email to ${email}: ${message.subject}`);
    return { sent: false, email, reason: "logged" };
  }

  try {
    const { data, error } = await new Resend(key).emails.send({
      ...emailSender(),
      to: email,
      ...message,
    });
    if (error) {
      console.error(`[parties] party invite email failed: ${error.message}`);
      return { sent: false, email, reason: "failed" };
    }
    return { sent: true, email, id: data?.id };
  } catch (error) {
    console.error("[parties] party invite email failed", error);
    return { sent: false, email, reason: "failed" };
  }
}

/** Sends without holding up the response; a failure is only logged. */
export function sendPartyInviteEmailLater(invite: PartyInvite): void {
  void sendPartyInviteEmail(invite).catch((error: unknown) => console.error("[parties] party invite email failed", error));
}


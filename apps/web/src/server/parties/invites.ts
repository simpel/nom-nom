import type { PartyInvite } from "@nom-nom/db";
import { displayName, notify } from "@/server/api/notify";
import type { Db } from "./party";

/**
 * link_party_invitee_by_email: the account that owns this address, if any.
 * Emails are stored lower case by Better Auth; compare without case anyway.
 */
export async function userIdForEmail(db: Db, email: string): Promise<string | null> {
  const user = await db.user.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" } },
    select: { id: true },
  });
  return user?.id ?? null;
}

/**
 * notify_party_invitee: puts the invite in the invitee's inbox, replacing an
 * older party_invite notification for the same party. Nothing for an invite
 * to an address without an account, or to the inviter themself.
 */
export async function notifyInvitee(db: Db, invite: PartyInvite): Promise<void> {
  if (!invite.inviteeId || invite.inviteeId === invite.inviterId) return;
  const party = await db.party.findUnique({ where: { id: invite.partyId }, select: { name: true } });
  await db.notification.deleteMany({
    where: { userId: invite.inviteeId, partyId: invite.partyId, kind: "party_invite" },
  });
  await notify(db, {
    userId: invite.inviteeId,
    kind: "party_invite",
    partyId: invite.partyId,
    title: "Dinner Party Invitation",
    body: `${await displayName(db, invite.inviterId)} invited you to join ${party?.name || "a dinner party"}.`,
  });
}

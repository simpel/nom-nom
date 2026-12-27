import { prisma, type PartyInvite } from "@nom-nom/db";
import { isPartyMember } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";
import type { Caller } from "@/server/api/handler";
import { visibleInvites } from "./party";

/**
 * An invite the caller may see (party_invites_select, plus an unclaimed
 * invite to their own address), checked for what they want to do with it:
 * `respond` (accept, decline) is the invitee's; `manage` (revoke, resend) is
 * the inviter's or any member's. 404 when they can't see it, 403 when they
 * can but it isn't theirs to do.
 */
export async function findInvite(user: Caller, id: string, action: "respond" | "manage"): Promise<PartyInvite> {
  const invite = await prisma.partyInvite.findFirst({
    where: { AND: [{ id }, { OR: [visibleInvites(user.id), { inviteeId: null, inviteeEmail: user.email }] }] },
  });
  if (!invite) throw notFound("That invite");
  const isInvitee = invite.inviteeId === user.id || (invite.inviteeId === null && invite.inviteeEmail === user.email);
  if (action === "respond" && !isInvitee) throw forbidden("Only the person invited can answer this invite.");
  if (action === "manage" && invite.inviterId !== user.id && !(await isPartyMember(user.id, invite.partyId))) {
    throw forbidden("Only members of this dinner party can do that.");
  }
  return invite;
}

import { hideEmailMatch } from "@/server/api/invite-privacy";
import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { badRequest, conflict } from "@/server/api/errors";
import { sendPartyInviteEmailLater } from "@/server/parties/invite-email";
import { notifyInvitee, userIdForEmail } from "@/server/parties/invites";
import { requireMember } from "@/server/parties/party";

const newInvite = z
  .object({
    party_id: z.uuid(),
    invitee_email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
    invitee_id: z.uuid().optional(),
  })
  .refine((v) => Boolean(v.invitee_email) !== Boolean(v.invitee_id), {
    message: "Give invitee_email or invitee_id, not both.",
  });

/**
 * Invites someone to a party by email or by account (inviteToParty), then
 * emails them (send-invite-email). Members only (party_invites_insert). An
 * address with an account is linked to it (link_party_invitee_by_email) and
 * the invitee is told in the inbox (notify_party_invitee). A declined or used
 * invite for the same person is reopened; a pending one is a 409.
 */
export const POST = route(async ({ user, body }) => {
  const input = await body(newInvite);
  const party = await requireMember(user, input.party_id);
  const email = input.invitee_email ?? null;
  if (email === user.email || input.invitee_id === user.id) throw badRequest("You can't invite yourself.", "self_invite");

  const invite = await prisma.$transaction(async (tx) => {
    const inviteeId = input.invitee_id ?? (email ? await userIdForEmail(tx, email) : null);
    if (inviteeId === user.id) throw badRequest("You can't invite yourself.", "self_invite");
    if (inviteeId) {
      if (!(await tx.profile.count({ where: { id: inviteeId } }))) throw badRequest("That person was not found.", "invalid_reference");
      if (await tx.partyMember.count({ where: { partyId: party.id, userId: inviteeId } })) {
        throw conflict("They're already in this dinner party.", "already_member");
      }
    }

    const existing = await tx.partyInvite.findFirst({
      where: inviteeId ? { partyId: party.id, inviteeId } : { partyId: party.id, inviteeId: null, inviteeEmail: email },
    });
    if (existing?.status === "pending") throw conflict("They're already invited to this dinner party.", "already_invited");

    const row = existing
      ? await tx.partyInvite.update({
          where: { id: existing.id },
          data: { inviterId: user.id, status: "pending", respondedAt: null },
        })
      : await tx.partyInvite.create({
          data: { partyId: party.id, inviterId: user.id, inviteeId, inviteeEmail: email },
        });
    await notifyInvitee(tx, row);
    return row;
  });

  sendPartyInviteEmailLater(invite);
  return hideEmailMatch(invite, user.id);
});

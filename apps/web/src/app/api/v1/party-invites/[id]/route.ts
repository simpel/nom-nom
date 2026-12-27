import { prisma, route } from "@/server/api/handler";
import { findInvite } from "@/server/parties/invite-access";

type Params = { id: string };

/**
 * Revokes an invite (revokePartyInvite): its inviter or a member of the party
 * (party_invites_delete). A pending invite's inbox notification goes with it.
 */
export const DELETE = route<Params>(async ({ user, params }) => {
  const invite = await findInvite(user, params.id, "manage");
  await prisma.$transaction(async (tx) => {
    await tx.partyInvite.delete({ where: { id: invite.id } });
    if (invite.status === "pending" && invite.inviteeId) {
      await tx.notification.deleteMany({ where: { userId: invite.inviteeId, partyId: invite.partyId, kind: "party_invite" } });
    }
  });
  return null;
});

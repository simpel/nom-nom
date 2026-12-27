import { prisma, route } from "@/server/api/handler";
import { conflict } from "@/server/api/errors";
import { findInvite } from "@/server/parties/invite-access";
import { addMember } from "@/server/parties/members";
import { partyJson } from "@/server/parties/party";

type Params = { id: string };

/**
 * Accepts a party invite (acceptPartyInvite, the inbox's Accept): the invitee
 * joins (follow removed, creator told, party touched) and the invite is
 * marked accepted. Accepting twice is fine; a declined invite needs a new one.
 */
export const POST = route<Params>(async ({ user, params }) => {
  const invite = await findInvite(user, params.id, "respond");
  if (invite.status === "declined") throw conflict("This invite was declined. Ask for a new one.", "invite_declined");
  return prisma.$transaction(async (tx) => {
    await addMember(tx, invite.partyId, user.id);
    const accepted = await tx.partyInvite.update({
      where: { id: invite.id },
      data: {
        status: "accepted",
        inviteeId: user.id,
        respondedAt: invite.status === "accepted" ? undefined : new Date(),
      },
    });
    const [party, members] = await Promise.all([
      tx.party.findUniqueOrThrow({ where: { id: invite.partyId } }),
      tx.partyMember.findMany({ where: { partyId: invite.partyId } }),
    ]);
    return { invite: accepted, party: partyJson(party), members };
  });
});

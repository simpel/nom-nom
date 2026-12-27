import { prisma, route } from "@/server/api/handler";
import { conflict } from "@/server/api/errors";
import { findInvite } from "@/server/parties/invite-access";

type Params = { id: string };

/** Declines a pending party invite (declinePartyInvite). The invitee only. */
export const POST = route<Params>(async ({ user, params }) => {
  const invite = await findInvite(user, params.id, "respond");
  if (invite.status === "accepted") throw conflict("This invite was already accepted.", "invite_accepted");
  if (invite.status === "declined") return invite;
  return prisma.partyInvite.update({
    where: { id: invite.id },
    data: { status: "declined", inviteeId: user.id, respondedAt: new Date() },
  });
});

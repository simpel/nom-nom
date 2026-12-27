import { route } from "@/server/api/handler";
import { conflict } from "@/server/api/errors";
import { sendPartyInviteEmail } from "@/server/parties/invite-email";
import { findInvite } from "@/server/parties/invite-access";

type Params = { id: string };

/**
 * Emails a pending invite again (resendPartyInvite). The inviter or a member.
 * Returns what happened: `sent`, or why not (`opted_out`, `logged`, …). Never
 * the address: an invitee's account email is not the inviter's to see.
 */
export const POST = route<Params>(async ({ user, params }) => {
  const invite = await findInvite(user, params.id, "manage");
  if (invite.status !== "pending") throw conflict("Only a pending invite can be sent again.", "invite_not_pending");
  const { sent, reason } = { reason: undefined, ...(await sendPartyInviteEmail(invite)) };
  return { sent, reason: reason ?? null };
});

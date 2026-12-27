type Invite = { inviteeId: string | null; inviteeEmail: string | null; status: string };

/**
 * An invite sent to an email address is linked to the account that owns it,
 * so the invitee sees it in their inbox. Everyone else sees only the address
 * until the invitee accepts: otherwise inviting an address would tell anyone
 * whether it has an account, and whose.
 */
export function hideEmailMatch<T extends Invite>(invite: T, uid: string): T {
  if (!invite.inviteeEmail || !invite.inviteeId || invite.inviteeId === uid || invite.status === "accepted") return invite;
  return { ...invite, inviteeId: null };
}

export const hideEmailMatches = <T extends Invite>(invites: T[], uid: string): T[] =>
  invites.map((invite) => hideEmailMatch(invite, uid));

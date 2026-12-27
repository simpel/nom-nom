import { prisma, route } from "@/server/api/handler";
import { conflict, forbidden } from "@/server/api/errors";
import { isPartyMember } from "@/server/api/access";
import type { Caller } from "@/server/api/handler";
import { displayName, notify } from "@/server/api/notify";
import { findVisibleParty } from "@/server/parties/party";

type Params = { id: string };

/**
 * Why the caller can't follow this party, or null when they can
 * (check_can_follow_party / party_followers_insert): it must be public and
 * not theirs, and they must not be a member of it.
 */
async function followBlock(user: Caller, partyId: string) {
  const party = await findVisibleParty(user, partyId);
  if (party.createdBy === user.id || (await isPartyMember(user.id, party.id))) {
    return { party, error: conflict("You're already in this dinner party.", "already_member") };
  }
  if (!party.isPublic) return { party, error: forbidden("Only public dinner parties can be followed.") };
  return { party, error: null };
}

/** Whether the caller follows the party and whether they may (check_can_follow_party). */
export const GET = route<Params>(async ({ user, params }) => {
  const { party, error } = await followBlock(user, params.id);
  const following = (await prisma.partyFollower.count({ where: { partyId: party.id, userId: user.id } })) > 0;
  return { following, canFollow: error === null };
});

/** Follows a public party (follow_party). Tells its creator (notify_party_followed). */
export const POST = route<Params>(async ({ user, params }) => {
  const { party, error } = await followBlock(user, params.id);
  if (error) throw error;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.partyFollower.createMany({ data: [{ partyId: party.id, userId: user.id }], skipDuplicates: true });
    if (count > 0 && party.createdBy) {
      await notify(tx, {
        userId: party.createdBy,
        actorId: user.id,
        kind: "party_followed",
        partyId: party.id,
        title: "New follower",
        body: `${await displayName(tx, user.id)} is now following ${party.name || "your dinner party"}.`,
      });
    }
    return tx.partyFollower.findUniqueOrThrow({ where: { partyId_userId: { partyId: party.id, userId: user.id } } });
  });
});

/** Stops following (unfollow_party). Fine when not following. */
export const DELETE = route<Params>(async ({ user, params }) => {
  await prisma.partyFollower.deleteMany({ where: { partyId: params.id, userId: user.id } });
  return null;
});

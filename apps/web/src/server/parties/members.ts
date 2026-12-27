import { displayName, notify } from "@/server/api/notify";
import { type Db, touchParty } from "./party";

/**
 * Adds a member and runs what the old party_members insert triggers did:
 * cleanup_follower_on_member_join, notify_party_joined, touch_party_updated_at.
 * Does nothing when they're already in. Returns whether a row was added.
 */
export async function addMember(db: Db, partyId: string, userId: string): Promise<boolean> {
  const { count } = await db.partyMember.createMany({ data: [{ partyId, userId }], skipDuplicates: true });
  if (count === 0) return false;

  await db.partyFollower.deleteMany({ where: { partyId, userId } });
  const party = await db.party.findUniqueOrThrow({ where: { id: partyId }, select: { name: true, createdBy: true } });
  if (party.createdBy && party.createdBy !== userId) {
    await notify(db, {
      userId: party.createdBy,
      actorId: userId,
      kind: "party_joined",
      partyId,
      title: "New Member Joined",
      body: `${await displayName(db, userId)} joined ${party.name || "your dinner party"}.`,
    });
  }
  await touchParty(db, partyId);
  return true;
}

/**
 * Removes a member. When nobody is left the party is deleted
 * (cleanup_empty_party); the caller then removes its photos once the
 * transaction has committed. Returns null when they weren't a member.
 */
export async function removeMember(db: Db, partyId: string, userId: string): Promise<{ partyDeleted: boolean } | null> {
  // Lock the party first: two last members leaving at once would otherwise
  // each still see the other and leave an empty party behind.
  await db.$queryRaw`SELECT id FROM parties WHERE id = ${partyId}::uuid FOR UPDATE`;
  const { count } = await db.partyMember.deleteMany({ where: { partyId, userId } });
  if (count === 0) return null;
  const left = await db.partyMember.count({ where: { partyId } });
  if (left === 0) {
    await db.party.deleteMany({ where: { id: partyId } });
    return { partyDeleted: true };
  }
  await touchParty(db, partyId);
  return { partyDeleted: false };
}

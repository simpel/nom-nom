import { prisma, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { deletePrefix } from "@/server/api/storage";
import { removeMember } from "@/server/parties/members";
import { requireMember } from "@/server/parties/party";

type Params = { id: string; userId: string };

/**
 * Leaves a party (your own id) or removes another member (leaveParty,
 * removeMember). Any member may remove any member (party_members_delete).
 * The last one out deletes the party and its photos (cleanup_empty_party).
 */
export const DELETE = route<Params>(async ({ user, params }) => {
  const party = await requireMember(user, params.id);
  const result = await prisma.$transaction((tx) => removeMember(tx, party.id, params.userId));
  if (!result) throw notFound("That member");
  if (result.partyDeleted) {
    await deletePrefix("party-photos", party.id).catch((e) => console.error("[parties] photo cleanup failed", e));
  }
  return result;
});

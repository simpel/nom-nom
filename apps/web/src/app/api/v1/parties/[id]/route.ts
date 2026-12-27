import { hideEmailMatches } from "@/server/api/invite-privacy";
import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { badRequest } from "@/server/api/errors";
import { readProfiles } from "@/server/api/profiles";
import { deleteObject, deletePrefix, keysBelongTo } from "@/server/api/storage";
import { findVisibleParty, partyJson, requireMember, visibleInvites, visibleMembers } from "@/server/parties/party";

type Params = { id: string };

/**
 * One party with the members and invites the caller may see
 * (fetchPartyIfMissing): a pending invitee can open the party they were
 * invited to before joining.
 */
export const GET = route<Params>(async ({ user, params }) => {
  const party = await findVisibleParty(user, params.id);
  const [members, invites] = await Promise.all([
    prisma.partyMember.findMany({ where: { AND: [{ partyId: party.id }, visibleMembers(user.id)] } }),
    prisma.partyInvite
      .findMany({ where: { AND: [{ partyId: party.id }, visibleInvites(user.id)] } })
      .then((rows) => hideEmailMatches(rows, user.id)),
  ]);
  const people = [user.id, ...members.map((m) => m.userId)];
  for (const invite of invites) {
    if (invite.inviterId) people.push(invite.inviterId);
    if (invite.inviteeId) people.push(invite.inviteeId);
  }
  if (party.createdBy) people.push(party.createdBy);
  return { party: partyJson(party), members, invites, profiles: await readProfiles(user.id, people) };
});

const patch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  about: z.string().trim().max(2000).optional(),
  is_public: z.boolean().optional(),
  photo_paths: z.array(z.string()).max(12).optional(),
});

/** Edits a party (updateParty, addPartyPhotos, setPartyCover). Members only (parties_update). */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const input = await body(patch);
  const party = await requireMember(user, params.id);
  if (input.photo_paths && !keysBelongTo(input.photo_paths, "party-photos", party.id)) {
    throw badRequest("Party photos must be uploaded to this party.");
  }
  const photoPaths = input.photo_paths && [...new Set(input.photo_paths)];
  const updated = await prisma.party.update({
    where: { id: party.id },
    data: { name: input.name, about: input.about, isPublic: input.is_public, photoPaths },
  });
  // Photos taken off the party are removed from storage.
  if (photoPaths) {
    const dropped = party.photoPaths.filter((key) => !photoPaths.includes(key));
    await Promise.all(dropped.map((key) => deleteObject(key).catch((e) => console.error("[parties] photo delete failed", e))));
  }
  return partyJson(updated);
});

/** Deletes a party and its photos. Any member may (parties_delete). */
export const DELETE = route<Params>(async ({ user, params }) => {
  const party = await requireMember(user, params.id);
  await prisma.party.delete({ where: { id: party.id } });
  await deletePrefix("party-photos", party.id).catch((e) => console.error("[parties] photo cleanup failed", e));
  return null;
});

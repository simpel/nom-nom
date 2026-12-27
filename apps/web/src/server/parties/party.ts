import { randomInt } from "node:crypto";
import { prisma, type Party, type Prisma, type PrismaClient } from "@nom-nom/db";
import { isPartyMember, memberOf, visibleParties } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";
import type { Caller } from "@/server/api/handler";

export type Db = PrismaClient | Prisma.TransactionClient;

/** A party in the row shape the app decodes, with `photo_path` (the cover) as the old trigger kept it. */
export function partyJson(party: Party) {
  return { ...party, photoPath: party.photoPaths[0] ?? null };
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** generate_party_invite_code(): 8 characters without look-alikes. Uniqueness is the caller's retry. */
export function newInviteCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** A typed or pasted code as stored: letters and digits only, upper case. */
export function normalizeCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** The party if the caller may see it (parties_select), else 404. */
export async function findVisibleParty(user: Caller, id: string): Promise<Party> {
  const party = await prisma.party.findFirst({ where: { AND: [{ id }, visibleParties(user.id, user.email)] } });
  if (!party) throw notFound("That dinner party");
  return party;
}

/** The party if the caller is a member: 404 when they can't see it, 403 when they can but aren't in it. */
export async function requireMember(user: Caller, id: string): Promise<Party> {
  const party = await findVisibleParty(user, id);
  if (!(await isPartyMember(user.id, id))) throw forbidden("Only members of this dinner party can do that.");
  return party;
}

/** touch_party_updated_at: a change inside the party bumps its updated_at. */
export async function touchParty(db: Db, partyId: string): Promise<void> {
  await db.party.updateMany({ where: { id: partyId }, data: { updatedAt: new Date() } });
}

/** party_members_select: your own rows, every row of your parties, and public parties' rows. */
export const visibleMembers = (uid: string): Prisma.PartyMemberWhereInput => ({
  OR: [{ userId: uid }, { party: memberOf(uid) }, { party: { isPublic: true } }],
});

/** party_invites_select: invites you sent or got, and every invite of your parties. */
export const visibleInvites = (uid: string): Prisma.PartyInviteWhereInput => ({
  OR: [{ inviterId: uid }, { inviteeId: uid }, { party: memberOf(uid) }],
});

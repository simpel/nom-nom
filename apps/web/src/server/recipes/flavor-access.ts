import { prisma } from "@nom-nom/db";
import { memberOf, visibleEaters, visibleParties } from "@/server/api/access";
import type { Caller } from "@/server/api/handler";

/**
 * Who may read a flavor profile. The old RPC was SECURITY DEFINER with no
 * check at all; this limits it to what the app shows: a party the caller can
 * see, and a person (or eater) who is the caller, theirs, or eats at one of
 * the caller's parties.
 */
export async function canSeeFlavorProfile(user: Caller, scope: "party" | "person", id: string): Promise<boolean> {
  if (scope === "party") {
    return (await prisma.party.count({ where: { AND: [{ id }, visibleParties(user.id, user.email)] } })) > 0;
  }
  if (id === user.id) return true;
  const sharesParty = { partyMemberships: { some: { party: memberOf(user.id) } } };
  const [person, eater] = await Promise.all([
    prisma.profile.count({ where: { id, ...sharesParty } }),
    prisma.eater.count({ where: { AND: [{ id }, { OR: [visibleEaters(user.id), { owner: sharesParty }] }] } }),
  ]);
  return person + eater > 0;
}

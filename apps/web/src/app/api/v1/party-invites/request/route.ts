import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { notifyInvitee } from "@/server/parties/invites";
import { normalizeCode } from "@/server/parties/party";

const request = z
  .object({ party_id: z.uuid().optional(), code: z.string().trim().min(1).max(64).optional() })
  .refine((v) => Boolean(v.party_id) !== Boolean(v.code), { message: "Give party_id or code, not both." });

/**
 * Files a pending invite for the caller from a party's invite code
 * (request_party_invite), so it lands in their inbox to accept or decline.
 * Knowing the code is the permission. A party id alone only works for a
 * public party: ids leak (old notifications, removed members), and a removed
 * member must not be able to walk back in with one. Returns `{ party_id }`; a
 * member, or someone already invited, gets it back as is. A declined or used
 * invite is replaced so the invitee is told again.
 */
export const POST = route(async ({ user, body }) => {
  const input = await body(request);
  const party = input.party_id
    ? await prisma.party.findUnique({ where: { id: input.party_id } })
    : await prisma.party.findUnique({ where: { inviteCode: normalizeCode(input.code!) } });
  if (!party || (input.party_id && !party.isPublic)) throw notFound("That invite");

  await prisma.$transaction(async (tx) => {
    if (party.createdBy === user.id) return;
    if (await tx.partyMember.count({ where: { partyId: party.id, userId: user.id } })) return;
    const existing = await tx.partyInvite.findFirst({ where: { partyId: party.id, inviteeId: user.id } });
    if (existing?.status === "pending") return;
    if (existing) await tx.partyInvite.delete({ where: { id: existing.id } });
    const invite = await tx.partyInvite.create({
      data: { partyId: party.id, inviterId: party.createdBy, inviteeId: user.id },
    });
    await notifyInvitee(tx, invite);
  });
  return { partyId: party.id };
});

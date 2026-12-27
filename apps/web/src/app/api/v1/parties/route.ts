import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { newInviteCode, partyJson } from "@/server/parties/party";

const newParty = z.object({
  name: z.string().trim().min(1).max(120),
  about: z.string().trim().max(2000).optional(),
  is_public: z.boolean().optional(),
});

/**
 * Creates a dinner party (createParty). The creator becomes its first member
 * (add_party_creator_as_member) and the server picks the invite code
 * (generate_party_invite_code). Photos are uploaded after, to
 * /api/v1/files with area `party-photos`, then set with PATCH.
 */
export const POST = route(async ({ user, body }) => {
  const input = await body(newParty);
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const party = await tx.party.create({
          data: {
            name: input.name,
            about: input.about ?? "",
            isPublic: input.is_public ?? false,
            inviteCode: newInviteCode(),
            createdBy: user.id,
          },
        });
        await tx.partyMember.create({ data: { partyId: party.id, userId: user.id } });
        const members = await tx.partyMember.findMany({ where: { partyId: party.id } });
        return { party: partyJson(party), members };
      });
    } catch (error) {
      // A clash on the invite code: try another one.
      const clash = (error as { code?: string }).code === "P2002" && String(error).includes("invite_code");
      if (!clash || attempt >= 4) throw error;
    }
  }
});

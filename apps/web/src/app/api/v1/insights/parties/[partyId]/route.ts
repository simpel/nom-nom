import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { memberOf } from "@/server/api/access";
import { notFound } from "@/server/api/errors";

const params = z.object({ partyId: z.uuid() });

/**
 * A party's cached AI insights (FoodStore.fetchInsights). party_insights_select:
 * a member, the creator, or anyone for a public party. 204 when none exist yet.
 */
export const GET = route<{ partyId: string }>(async ({ user, params: raw }) => {
  const { partyId } = params.parse(raw);
  const visible = await prisma.party.count({
    where: { id: partyId, OR: [memberOf(user.id), { createdBy: user.id }, { isPublic: true }] },
  });
  if (!visible) throw notFound("That party");
  return prisma.partyInsight.findUnique({ where: { partyId } });
});

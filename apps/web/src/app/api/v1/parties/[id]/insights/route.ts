import { prisma, route } from "@/server/api/handler";
import { memberOf } from "@/server/api/access";
import { notFound } from "@/server/api/errors";

type Params = { id: string };

/**
 * The party's cached insights (fetchInsights), or 204 while there are none.
 * Readable by members, the creator and anyone for a public party
 * (party_insights_select).
 */
export const GET = route<Params>(async ({ user, params }) => {
  const party = await prisma.party.findFirst({
    where: { AND: [{ id: params.id }, { OR: [memberOf(user.id), { createdBy: user.id }, { isPublic: true }] }] },
    select: { id: true, insight: true },
  });
  if (!party) throw notFound("That dinner party");
  return party.insight;
});

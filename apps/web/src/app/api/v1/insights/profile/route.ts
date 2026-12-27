import { prisma, route } from "@/server/api/handler";

/** Your own AI taste profile (profile_insights_select: only yours). 204 when none exists yet. */
export const GET = route(async ({ user }) => prisma.profileInsight.findUnique({ where: { profileId: user.id } }));

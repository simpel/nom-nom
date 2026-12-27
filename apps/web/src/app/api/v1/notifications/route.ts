import { prisma, route } from "@/server/api/handler";

/** Your inbox, newest first (notifications_select_own). */
export const GET = route(async ({ user }) =>
  prisma.notification.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
);

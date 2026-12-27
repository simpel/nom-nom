import { prisma, route } from "@/server/api/handler";

/** Marks every unread notification of yours read. Returns `{ count }`. */
export const POST = route(async ({ user }) => {
  const { count } = await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return { count };
});

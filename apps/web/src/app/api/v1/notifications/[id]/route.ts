import { z } from "zod";
import { idParam, prisma, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";

/**
 * Mark read or unread. `{ read: true|false }`, or the app's current
 * `{ read_at: "<iso>" | null }`; a read time is always the server's clock.
 */
const readPatch = z
  .object({ read: z.boolean().optional(), read_at: z.iso.datetime({ offset: true }).nullable().optional() })
  .refine((b) => b.read !== undefined || b.read_at !== undefined, { message: "Send `read`." });

type Params = { id: string };

async function own(uid: string, params: Params) {
  const { id } = idParam.parse(params);
  const row = await prisma.notification.findFirst({ where: { id, userId: uid }, select: { id: true } });
  if (!row) throw notFound("That notification");
  return id;
}

/** notifications_update_own */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const patch = await body(readPatch);
  const id = await own(user.id, params);
  const read = patch.read ?? patch.read_at !== null;
  return prisma.notification.update({ where: { id }, data: { readAt: read ? new Date() : null } });
});

/** notifications_delete_own */
export const DELETE = route<Params>(async ({ user, params }) => {
  const id = await own(user.id, params);
  await prisma.notification.delete({ where: { id } });
});

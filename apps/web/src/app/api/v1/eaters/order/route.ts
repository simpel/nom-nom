import { prisma, route } from "@/server/api/handler";
import { forbidden } from "@/server/api/errors";
import { eaterOrder } from "@/server/meals/schemas";

/**
 * Reorders the caller's eaters in one go (FoodStore.reorderEaters, which
 * PATCHed each row): `ids` in their new order get sort_index 0, 1, 2…
 * Every id must be one of the caller's eaters. Returns them in order.
 */
export const PUT = route(async ({ user, body }) => {
  const ids = [...new Set((await body(eaterOrder)).ids)];
  const mine = await prisma.eater.count({ where: { ownerId: user.id, id: { in: ids } } });
  if (mine !== ids.length) throw forbidden("You can only order your own eaters.");
  await prisma.$transaction(
    ids.map((id, sortIndex) => prisma.eater.update({ where: { id }, data: { sortIndex } })),
  );
  return prisma.eater.findMany({ where: { id: { in: ids } }, orderBy: { sortIndex: "asc" } });
});

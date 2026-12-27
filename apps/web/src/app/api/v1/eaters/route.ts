import { prisma, route } from "@/server/api/handler";
import { visibleEaters } from "@/server/api/access";
import { newEater } from "@/server/meals/schemas";

/** The eaters the caller may see (eaters_select): their own, and those of anyone who invited them to a meal. */
export const GET = route(async ({ user }) =>
  prisma.eater.findMany({ where: visibleEaters(user.id), orderBy: [{ ownerId: "asc" }, { sortIndex: "asc" }] }),
);

/** Adds an eater to the caller's table (FoodStore.addEater, eaters_insert_own). Goes last unless `sort_index` is sent. */
export const POST = route(async ({ user, body }) => {
  const input = await body(newEater);
  let sortIndex = input.sort_index;
  if (sortIndex === undefined) {
    const last = await prisma.eater.aggregate({ where: { ownerId: user.id }, _max: { sortIndex: true } });
    sortIndex = (last._max.sortIndex ?? -1) + 1;
  }
  return prisma.eater.create({ data: { ownerId: user.id, name: input.name, sortIndex } });
});

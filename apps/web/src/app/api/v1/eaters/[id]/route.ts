import { prisma, route } from "@/server/api/handler";
import { visibleEaters } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";
import { eaterPatch } from "@/server/meals/schemas";

type Params = { id: string };

async function ownEaterOr4xx(uid: string, id: string) {
  const eater = await prisma.eater.findFirst({ where: { AND: [{ id }, visibleEaters(uid)] } });
  if (!eater) throw notFound("That eater");
  if (eater.ownerId !== uid) throw forbidden("Only their owner can change an eater.");
  return eater;
}

/**
 * Renames, (de)activates or moves an eater (FoodStore.update(eater:);
 * "delete" in the app is `is_active: false`). eaters_update_own.
 */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const input = await body(eaterPatch);
  const eater = await ownEaterOr4xx(user.id, params.id);
  return prisma.eater.update({
    where: { id: eater.id },
    data: { name: input.name, isActive: input.is_active, sortIndex: input.sort_index },
  });
});

/** Deletes an eater and their ratings (eaters_delete_own; the old FK cascaded the ratings). */
export const DELETE = route<Params>(async ({ user, params }) => {
  const eater = await ownEaterOr4xx(user.id, params.id);
  await prisma.$transaction([
    prisma.mealRating.deleteMany({ where: { eaterId: eater.id } }),
    prisma.eater.delete({ where: { id: eater.id } }),
  ]);
});

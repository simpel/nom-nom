import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { forbidden } from "@/server/api/errors";
import { ownMealOr4xx } from "@/server/meals/guards";
import { touchParties } from "@/server/meals/side-effects";

type Params = { id: string };
const partySet = z.object({ party_ids: z.array(z.uuid()).max(100) });

/**
 * Sets which parties a meal was served to (FoodStore.applyMealParties): the
 * cook only. meal_parties_insert: every added party must be one the cook is a
 * member of. Removing is always the cook's to do (meal_parties_delete).
 * Touches every party added or removed. Returns the meal's rows.
 */
export const PUT = route<Params>(async ({ user, params, body }) => {
  const { party_ids } = await body(partySet);
  const meal = await ownMealOr4xx(user.id, params.id);
  const wanted = new Set(party_ids);

  return prisma.$transaction(async (tx) => {
    const current = await tx.mealParty.findMany({ where: { mealId: meal.id }, select: { partyId: true } });
    const have = new Set(current.map((r) => r.partyId));
    const toAdd = [...wanted].filter((id) => !have.has(id));
    const toRemove = [...have].filter((id) => !wanted.has(id));

    if (toAdd.length) {
      const mine = await tx.partyMember.count({ where: { userId: user.id, partyId: { in: toAdd } } });
      if (mine !== toAdd.length) throw forbidden("Share meals only to parties you are a member of.");
      await tx.mealParty.createMany({ data: toAdd.map((partyId) => ({ mealId: meal.id, partyId })), skipDuplicates: true });
    }
    if (toRemove.length) await tx.mealParty.deleteMany({ where: { mealId: meal.id, partyId: { in: toRemove } } });
    await touchParties(tx, [...toAdd, ...toRemove]);
    return tx.mealParty.findMany({ where: { mealId: meal.id }, orderBy: { createdAt: "asc" } });
  });
});

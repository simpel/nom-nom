import { prisma, route } from "@/server/api/handler";
import { isPartyMember } from "@/server/api/access";
import { forbidden, notFound } from "@/server/api/errors";
import { visibleMealOr404 } from "@/server/meals/guards";
import { touchParties } from "@/server/meals/side-effects";

type Params = { id: string; partyId: string };

/**
 * Takes a meal off one party (meal_parties_delete): the cook, or any member
 * of that party. Touches the party.
 */
export const DELETE = route<Params>(async ({ user, params }) => {
  const meal = await visibleMealOr404(user.id, params.id);
  const row = await prisma.mealParty.findUnique({ where: { mealId_partyId: { mealId: meal.id, partyId: params.partyId } } });
  if (!row) throw notFound("That party share");
  if (meal.createdBy !== user.id && !(await isPartyMember(user.id, row.partyId))) throw forbidden();
  await prisma.$transaction(async (tx) => {
    await tx.mealParty.delete({ where: { id: row.id } });
    await touchParties(tx, [row.partyId]);
  });
});

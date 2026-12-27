import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { memberOf } from "@/server/api/access";

const filter = z.object({ recipe_id: z.uuid() });

/**
 * Every note on a recipe from the caller's parties (loadPartyRecipeNotes):
 * notes are readable by the party's members only (party_recipe_notes_select).
 */
export const GET = route(async ({ user, query }) => {
  const { recipe_id } = query(filter);
  return prisma.partyRecipeNote.findMany({ where: { recipeId: recipe_id, party: memberOf(user.id) } });
});

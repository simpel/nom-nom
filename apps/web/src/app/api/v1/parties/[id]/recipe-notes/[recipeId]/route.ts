import { z } from "zod";
import { prisma, route } from "@/server/api/handler";
import { canReadRecipe } from "@/server/api/access";
import { notFound } from "@/server/api/errors";
import { requireMember } from "@/server/parties/party";

type Params = { id: string; recipeId: string };

const note = z.object({ body: z.string().max(10000) });

/**
 * Replaces the party's note on a recipe (saveNote); an empty body deletes it.
 * A member, on a recipe they can read (party_recipe_notes_insert/update).
 */
export const PUT = route<Params>(async ({ user, params, body }) => {
  const input = await body(note);
  const party = await requireMember(user, params.id);
  if (!(await canReadRecipe(user.id, params.recipeId))) throw notFound("That recipe");
  const text = input.body.trim();
  const key = { partyId: party.id, recipeId: params.recipeId };
  if (!text) {
    await prisma.partyRecipeNote.deleteMany({ where: key });
    return null;
  }
  return prisma.partyRecipeNote.upsert({
    where: { partyId_recipeId: key },
    create: { ...key, body: text, updatedBy: user.id },
    update: { body: text, updatedBy: user.id },
  });
});

/** Deletes the party's note on a recipe. Members only (party_recipe_notes_delete). */
export const DELETE = route<Params>(async ({ user, params }) => {
  const party = await requireMember(user, params.id);
  await prisma.partyRecipeNote.deleteMany({ where: { partyId: party.id, recipeId: params.recipeId } });
  return null;
});

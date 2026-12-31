import { db, idParam, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { cleanAliases, termPatch } from "@/server/recipes/taxonomy-terms";

/** Rename a term or change its aliases or rating traits (taxonomy_terms_update: any signed-in user). */
export const PATCH = route<{ id: string }>(async ({ params, body }) => {
  const { id } = idParam.parse(params);
  const patch = await body(termPatch);
  const updated = await db.orm.public.TaxonomyTerm.where({ id }).updateFirst({
    name: patch.name,
    aliases: patch.aliases ? cleanAliases(patch.aliases) : undefined,
    ratingTraits: patch.rating_traits,
  });
  if (!updated) throw notFound("That term");
  return updated;
});

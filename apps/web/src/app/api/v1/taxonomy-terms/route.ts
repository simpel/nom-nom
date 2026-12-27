import { prisma, route } from "@/server/api/handler";
import { badRequest } from "@/server/api/errors";
import { cleanAliases, newTerm, termSlug } from "@/server/recipes/taxonomy-terms";

/**
 * Add a taxonomy term (taxonomy_terms_insert: any signed-in user). Its
 * embedding is left empty; a term without one still matches by slug or alias.
 */
export const POST = route(async ({ body }) => {
  const term = await body(newTerm);
  const slug = termSlug(term.slug ?? term.name);
  if (!slug) throw badRequest("A term needs a name.");
  return prisma.taxonomyTerm.create({
    data: {
      dimension: term.dimension,
      slug,
      name: term.name,
      aliases: cleanAliases(term.aliases ?? []),
      ratingTraits: term.rating_traits ?? [],
    },
  });
});

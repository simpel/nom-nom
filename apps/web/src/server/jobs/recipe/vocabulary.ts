import { randomUUID } from "node:crypto";
import { prisma } from "@nom-nom/db";
import { resolveTaxonomyTerm } from "@/server/recipes/taxonomy";
import { embedTexts, toVector } from "./embeddings";

/**
 * The vocabulary half of canonicalize-ingredients: each proposed canonical
 * name is embedded and matched against ingredient_vocabulary by cosine
 * similarity (the old match_ingredient_vocabulary RPC). A match reuses the
 * row and records the name as an alias (append_ingredient_alias); no match
 * creates a row. Categories are resolved to `ingredient_category` terms.
 */

export const MATCH_THRESHOLD = 0.83;

export type ProposedIngredient = { canonical_name: string; category: string };

async function nearestVocabulary(embedding: number[]): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    select id from ingredient_vocabulary
    where embedding is not null and 1 - (embedding <=> ${toVector(embedding)}::vector) > ${MATCH_THRESHOLD}
    order by embedding <=> ${toVector(embedding)}::vector
    limit 1`;
  return rows[0]?.id ?? null;
}

/** The ingredient_category term for each category name; one that fails to resolve keeps its raw name. */
async function resolveCategories(names: string[]) {
  const resolved = new Map<string, { id: string; slug: string }>();
  for (const name of new Set(names.filter(Boolean))) {
    try {
      const term = await resolveTaxonomyTerm("ingredient_category", name);
      if (term) resolved.set(name, { id: term.id, slug: term.slug });
    } catch (error) {
      console.warn(`[canonicalize-ingredients] could not resolve category "${name}"`, error);
    }
  }
  return resolved;
}

/** Maps each unique canonical name to an ingredient_vocabulary id, creating rows as needed. */
export async function resolveVocabulary(items: ProposedIngredient[]): Promise<Map<string, string>> {
  const names = [...new Set(items.map((i) => i.canonical_name))];
  const ids = new Map<string, string>();
  if (!names.length) return ids;

  const categories = await resolveCategories(items.map((i) => i.category));
  const embeddings = await embedTexts(names);

  for (const [index, name] of names.entries()) {
    const embedding = embeddings[index];
    const match = await nearestVocabulary(embedding);
    if (match) {
      await prisma.$executeRaw`
        update ingredient_vocabulary set aliases = array_append(aliases, ${name})
        where id = ${match}::uuid and not (${name} = any(aliases))`;
      ids.set(name, match);
      continue;
    }

    const rawCategory = items.find((i) => i.canonical_name === name)?.category || "other";
    const term = categories.get(rawCategory);
    const inserted = await prisma.$queryRaw<{ id: string }[]>`
      insert into ingredient_vocabulary (id, canonical_name, category, category_id, aliases, embedding)
      values (${randomUUID()}::uuid, ${name}, ${term?.slug ?? rawCategory.toLowerCase().trim()},
              ${term?.id ?? null}::uuid, ${[name]}::text[], ${toVector(embedding)}::vector)
      on conflict (canonical_name) do nothing
      returning id`;
    // A concurrent job created the same name first: use its row.
    const id = inserted[0]?.id ?? (await prisma.ingredientVocabulary.findUnique({ where: { canonicalName: name } }))?.id;
    if (id) ids.set(name, id);
  }
  return ids;
}

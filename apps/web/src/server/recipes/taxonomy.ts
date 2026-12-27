import { randomUUID } from "node:crypto";
import { prisma, type RatingTrait } from "@nom-nom/db";
import { chatJson, embed } from "./ai-client";

/**
 * Port of _shared/taxonomy-resolver.ts and _shared/rating-traits.ts: maps a
 * proposed term ("stir-fry") onto a taxonomy term by slug, then alias, then
 * embedding similarity (pgvector, the old match_taxonomy_terms RPC), and
 * registers a new term (with rating traits) when nothing matches.
 */

export type ResolvedTerm = { id: string; dimension: string; slug: string; name: string };

const MATCH_THRESHOLD = 0.82;
const TRAITS: RatingTrait[] = ["crust", "saucy", "raw", "meat_fish", "starch", "smoky"];
const TRAIT_DIMENSIONS = new Set(["recipe_kind", "cooking_method"]);
const select = { id: true, dimension: true, slug: true, name: true } as const;

const toSlug = (text: string) =>
  text.trim().toLowerCase().replace(/[\s\-–—]+/g, "_").replace(/[^a-z0-9_]/g, "").replace(/^_+|_+$/g, "");

const toName = (text: string) =>
  text.trim().replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");

const vector = (embedding: number[]) => `[${embedding.join(",")}]`;

async function nearest(dimension: string, embedding: number[], threshold: number) {
  const rows = await prisma.$queryRaw<ResolvedTerm[]>`
    select id, dimension, slug, name from taxonomy_terms
    where dimension = ${dimension} and embedding is not null
      and 1 - (embedding <=> ${vector(embedding)}::vector) > ${threshold}
    order by embedding <=> ${vector(embedding)}::vector
    limit 1`;
  return rows[0] ?? null;
}

export async function resolveTaxonomyTerm(dimension: string, proposed: string): Promise<ResolvedTerm | null> {
  const raw = proposed.trim();
  const slug = toSlug(raw);
  if (!slug) return null;
  const lower = raw.toLowerCase();

  const exact =
    (await prisma.taxonomyTerm.findUnique({ where: { dimension_slug: { dimension, slug } }, select })) ??
    (await prisma.taxonomyTerm.findFirst({ where: { dimension, aliases: { has: lower } }, select }));
  if (exact) return exact;

  const embedding = await embed(raw);
  if (embedding) {
    const match = await nearest(dimension, embedding, MATCH_THRESHOLD);
    if (match) {
      // append_taxonomy_term_alias
      await prisma.$executeRaw`
        update taxonomy_terms set aliases = array_append(aliases, ${lower}), updated_at = now()
        where id = ${match.id}::uuid and not (${lower} = any(aliases))`;
      return match;
    }
  }

  const name = toName(raw);
  const traits = await suggestRatingTraits(dimension, name, embedding);
  const id = randomUUID();
  const inserted = await prisma.$queryRaw<ResolvedTerm[]>`
    insert into taxonomy_terms (id, dimension, slug, name, aliases, rating_traits, embedding, updated_at)
    values (${id}::uuid, ${dimension}, ${slug}, ${name}, ${[lower]}::text[], ${traits}::rating_trait[],
            ${embedding ? vector(embedding) : null}::vector, now())
    on conflict (dimension, slug) do nothing
    returning id, dimension, slug, name`;
  return inserted[0] ?? (await prisma.taxonomyTerm.findUnique({ where: { dimension_slug: { dimension, slug } }, select }));
}

/** Resolves each proposed term, ignoring failures (a missing term is never fatal). */
export async function resolveTerms(terms: { recipe_kind?: string | null; cooking_method?: string | null; cuisine?: string | null }) {
  const resolve = async (dimension: string, term?: string | null) => {
    if (!term) return null;
    try {
      return await resolveTaxonomyTerm(dimension, term);
    } catch (error) {
      console.warn(`[recipes] could not resolve ${dimension} "${term}"`, error);
      return null;
    }
  };
  const [recipeKind, cookingMethod, cuisine] = await Promise.all([
    resolve("recipe_kind", terms.recipe_kind),
    resolve("cooking_method", terms.cooking_method),
    resolve("cuisine", terms.cuisine),
  ]);
  return { recipeKind, cookingMethod, cuisine };
}

const TRAITS_PROMPT = `You classify a recipe kind or a cooking method for a dinner-rating app.
Pick every trait that usually applies, from this list only:
- crust: has a crust, crisp coating or crisp edges (pizza, pie, fried, baked, roasted, grilled)
- saucy: built around a sauce, broth or liquid (stew, soup, curry, risotto)
- raw: mostly raw or cured, not cooked (salad, ceviche, gravlax)
- meat_fish: centred on a piece of meat or fish (roast, steak, burger, seafood)
- starch: centred on pasta, rice, noodles or dough (pasta, risotto, dumplings, bowls)
- smoky: smoked or chargrilled flavour (bbq, smoking, grilling)
Pick none if none fit. Answer as JSON: {"traits": ["..."]}`;

const known = (value: unknown): RatingTrait[] | null =>
  Array.isArray(value) ? [...new Set(value.filter((t): t is RatingTrait => TRAITS.includes(t)))] : null;

/** The model picks from the fixed list; failing that, the nearest term of the dimension lends its traits. */
async function suggestRatingTraits(dimension: string, name: string, embedding: number[] | null): Promise<RatingTrait[]> {
  if (!TRAIT_DIMENSIONS.has(dimension)) return [];
  try {
    return await chatJson({
      feature: "taxonomy-traits",
      system: TRAITS_PROMPT,
      user: `${dimension === "recipe_kind" ? "Recipe kind" : "Cooking method"}: ${name}`,
      parse: (content) => {
        try {
          return known(JSON.parse(content).traits);
        } catch {
          return null;
        }
      },
    });
  } catch (error) {
    console.warn("[recipes] rating traits model failed", error);
  }
  if (!embedding) return [];
  const match = await nearest(dimension, embedding, 0.5);
  if (!match) return [];
  const row = await prisma.taxonomyTerm.findUnique({ where: { id: match.id }, select: { ratingTraits: true } });
  return row?.ratingTraits ?? [];
}

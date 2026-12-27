import { z } from "zod";
import { RatingTrait } from "@nom-nom/db";
import { tidy } from "./text";

/** Bodies for /api/v1/taxonomy-terms (taxonomy_terms_insert / _update: any signed-in user). */

export const DIMENSIONS = ["cuisine", "recipe_kind", "cooking_method", "ingredient_category"] as const;

const traits = z.array(z.enum(Object.values(RatingTrait) as [RatingTrait, ...RatingTrait[]])).max(10);
const aliases = z.array(z.string().max(100)).max(50);

export const newTerm = z.object({
  dimension: z.enum(DIMENSIONS),
  name: z.string().min(1).max(100).transform(tidy),
  slug: z.string().max(100).optional(),
  aliases: aliases.optional(),
  rating_traits: traits.optional(),
});

export const termPatch = z.object({
  name: z.string().min(1).max(100).transform(tidy).optional(),
  aliases: aliases.optional(),
  rating_traits: traits.optional(),
});

/** The resolver's slug: lower case, words joined by "_". */
export const termSlug = (text: string) =>
  text.trim().toLowerCase().replace(/[\s\-–—]+/g, "_").replace(/[^a-z0-9_]/g, "").replace(/^_+|_+$/g, "");

export const cleanAliases = (list: string[]) => [...new Set(list.map((a) => a.trim().toLowerCase()).filter(Boolean))];

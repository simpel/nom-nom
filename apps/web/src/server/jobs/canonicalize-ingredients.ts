import { z } from "zod";
import { prisma } from "@nom-nom/db";
import { chatJson } from "@/server/recipes/ai-client";
import { asGroups, flattenIngredients, parseModelJson } from "@/server/recipes/text";
import { resolveVocabulary } from "./recipe/vocabulary";

/**
 * Port of functions/canonicalize-ingredients: maps a recipe's raw ingredient
 * lines onto ingredient_vocabulary so taste stats work on atomic, categorised,
 * language-independent ingredients, and replaces its
 * recipe_ingredients_canonical rows. Two steps, because the model alone can't
 * make two recipes converge on the same string: the model splits, translates
 * and categorises each line, then each name is matched by embedding
 * (recipe/vocabulary.ts). Queued when a recipe is created or its ingredients change.
 */

const data = z.object({ recipeId: z.uuid() });

const SYSTEM_PROMPT = `You are a multilingual culinary ingredient analyst.

Given this list of raw ingredient lines from a recipe (they may be in any language,
and a single line may bundle several distinct ingredients together):

For EVERY distinct flavor-relevant ingredient you can identify (splitting bundled
lines apart), return one entry with:
- "raw_text": the exact original line it came from (verbatim, keep bundled lines
  identical across their split-out entries)
- "canonical_name": the ingredient's core identity, translated to English,
  lowercase, singular, stripped of quantity/prep/cut/brand detail, and merged with
  its common variants (e.g. "kanelstång" and "cinnamon stick" both become
  "cinnamon"; "boneless chicken thighs" becomes "chicken"; "dried guajillo chiles"
  becomes "guajillo chile")
- "category": the ingredient's culinary category (e.g. protein, produce, dairy, grain, herb, spice, condiment, baking, pantry, other)

Skip ingredients too ubiquitous to signal taste preference: plain salt, plain
black pepper, water, and cooking oil used generically (not a distinctive oil like
sesame or truffle oil).

Return a single JSON object: { "items": [{ "raw_text": "...", "canonical_name": "...", "category": "..." }, ...] }
Return ONLY valid JSON, no markdown fences or commentary.`;

const reply = z.object({
  items: z.array(z.object({ raw_text: z.string(), canonical_name: z.string(), category: z.string().default("other") })),
});

/** The recipe's raw lines, as the model and the change check see them. */
const rawLines = (groups: unknown) => flattenIngredients(asGroups(groups)).map((i) => i.ingredient).filter(Boolean);

export async function run(input: Record<string, unknown>): Promise<void> {
  const { recipeId } = data.parse(input);
  const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
  if (!recipe || recipe.isDeleted) return;

  const lines = rawLines(recipe.ingredientGroups);
  let items: z.infer<typeof reply>["items"] = [];
  if (lines.length) {
    const user = lines.map((line) => `- ${line}`).join("\n");
    const parsed = await chatJson({
      feature: "canonicalize-ingredients",
      system: SYSTEM_PROMPT,
      user,
      attempts: 2,
      parse: (content) => {
        const result = reply.safeParse(parseModelJson(content));
        return result.success ? result.data : null;
      },
      log: { type: "ingredient_canonicalize", entityId: recipe.id, prompt: user },
    });
    items = parsed.items
      .map((i) => ({ raw_text: i.raw_text.trim(), canonical_name: i.canonical_name.trim().toLowerCase(), category: i.category.trim() }))
      .filter((i) => i.raw_text && i.canonical_name);
  }

  const ids = await resolveVocabulary(items);
  const rows = items.flatMap((i) => {
    const canonicalIngredientId = ids.get(i.canonical_name);
    return canonicalIngredientId ? [{ recipeId: recipe.id, rawText: i.raw_text, canonicalIngredientId }] : [];
  });

  await prisma.$transaction(async (tx) => {
    // Lock the recipe; if its ingredients changed meanwhile, the job that change queued writes the rows.
    const [now] = await tx.$queryRaw<{ ingredient_groups: unknown }[]>`
      select ingredient_groups from recipes where id = ${recipe.id}::uuid for update`;
    if (!now || JSON.stringify(rawLines(now.ingredient_groups)) !== JSON.stringify(lines)) return;
    await tx.recipeIngredientCanonical.deleteMany({ where: { recipeId: recipe.id } });
    if (rows.length) await tx.recipeIngredientCanonical.createMany({ data: rows, skipDuplicates: true });
  });
}

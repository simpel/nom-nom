import { z } from "zod";

/**
 * Text helpers shared by the recipe routes and the AI ports: name
 * normalisation (the app's `normalizedForMatching`), slugs, and the
 * `ingredient_groups` shape `[{ name, ingredients: [{ quantity, measurement, ingredient }] }]`.
 */

/** Trimmed, inner whitespace collapsed. */
export const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** Case-, diacritic- and punctuation-insensitive key: "Köttbullar!" → "kottbullar". */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The app's category slug: lower case, words of letters and digits joined by "-". */
export function categorySlug(name: string): string {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join("-");
}

export const ingredientSchema = z.object({
  quantity: z.string().max(100).optional().default(""),
  measurement: z.string().max(100).optional().default(""),
  ingredient: z.string().max(500),
});

export const ingredientGroupSchema = z.object({
  name: z.string().max(200).nullable().optional().default(null),
  ingredients: z.array(ingredientSchema).max(200),
});

export const ingredientGroupsSchema = z.array(ingredientGroupSchema).max(50);

export type Ingredient = z.infer<typeof ingredientSchema>;
export type IngredientGroup = z.infer<typeof ingredientGroupSchema>;

/** Reads a stored `ingredient_groups` value leniently (it is untyped JSON). */
export function asGroups(value: unknown): IngredientGroup[] {
  const parsed = ingredientGroupsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function flattenIngredients(groups: IngredientGroup[]): Ingredient[] {
  return groups.flatMap((g) => g.ingredients);
}

/** "500 g flour". */
export function ingredientLine(ing: Ingredient): string {
  return [ing.quantity, ing.measurement, ing.ingredient].map((s) => s?.trim()).filter(Boolean).join(" ");
}

/** The groups as prompt text: named groups get a "Sauce:" heading, lines are "- …". */
export function ingredientGroupsText(groups: IngredientGroup[]): string {
  return groups
    .map((g) => {
      const lines = g.ingredients.map((ing) => `- ${ingredientLine(ing)}`);
      const name = g.name?.trim();
      return name ? [`${name}:`, ...lines].join("\n") : lines.join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** A model reply as JSON: code fences and trailing commas stripped, the outermost object taken. */
export function parseModelJson(content: string): any {
  const text = content.trim().replace(/^```(?:json)?/, "").replace(/```$/, "");
  const start = text.indexOf("{");
  const startArr = text.indexOf("[");
  const from = startArr >= 0 && (start < 0 || startArr < start) ? startArr : start;
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  if (from < 0 || end <= from) return null;
  try {
    return JSON.parse(text.slice(from, end + 1).replace(/,\s*([}\]])/g, "$1"));
  } catch {
    return null;
  }
}

/** Trimmed to `max` characters, cut at a word boundary with an ellipsis. */
export function clip(value: unknown, max: number): string {
  const text = String(value ?? "").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}\u2026`;
}

/** Health verdict for a score, used when the model names an unknown one. */
export function verdictFor(score: number): string {
  if (score >= 80) return "Nutritious";
  if (score >= 60) return "Balanced";
  if (score >= 40) return "Moderate";
  return "Indulgent";
}

export const VERDICTS = ["Nutritious", "Balanced", "Moderate", "Indulgent"];

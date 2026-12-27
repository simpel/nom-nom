import { z } from "zod";
import { chatJson, NIL_UUID, type UserContent } from "./ai-client";
import { resolveTerms } from "./taxonomy";
import { parseModelJson, VERDICTS, verdictFor } from "./text";

/** Port of the parse-recipe edge function: recipe photos → one structured recipe. */

const SYSTEM_PROMPT = `Analyze the provided photo(s) of a recipe (which may span across multiple cookbook pages, recipe cards, or notes).
Extract the recipe into a single JSON object matching this schema:
{
  "name": "string (recipe title)",
  "serves": integer or null (e.g. 4),
  "cuisine": "string or null - Identify the culinary tradition with a wide, canonical category (e.g. 'asian', 'mexican', 'italian', 'nordic', 'mediterranean', 'indian', 'middle_eastern', 'american', 'french', 'japanese', 'thai', 'korean', 'greek', 'spanish', 'chinese', 'vietnamese', 'moroccan'). Never use compound, crossover, or hyperspecific variants (e.g. use 'mexican', NEVER 'mexican crossover' or 'mexican/south american'). If no specific kitchen category clearly fits, set to null.",
  "cooking_method": "string or null - Primary cooking method (e.g. 'baking', 'grilling', 'slow_cooking', 'roasting', 'steaming', 'frying', 'sauteing', 'simmering', 'raw_cured', 'smoking'). If none clearly dominates, set to null.",
  "recipe_kind": "string or null - The culinary format/kind of the recipe (e.g. 'stew', 'casserole', 'soup', 'bbq', 'pasta', 'pizza', 'curry', 'salad', 'roast', 'stir_fry', 'sandwich', 'pie', 'tacos', 'risotto'). If ambiguous, set to null.",
  "effort": integer or null (1 for quick/simple <=30m, 2 for medium 30-60m, 3 for elaborate >60m),
  "ingredient_groups": [
    {
      "name": "string or null (the recipe's own heading for this group, e.g. 'Sauce', 'Salad', 'Dough'; null when the ingredients have no heading)",
      "ingredients": [
        {
          "quantity": "string (e.g. '500', '2', '1/2', or '' if none)",
          "measurement": "string (e.g. 'g', 'ml', 'tbsp', 'tsp', 'cups', 'pinch', or '' if none)",
          "ingredient": "string (e.g. 'all-purpose flour', 'garlic, minced')"
        }
      ]
    }
  ],
  "instructions": [
    "string (step 1 without number prefix)",
    "string (step 2 without number prefix)"
  ],
  "health_score": integer (1-100 based on nutritional profiling of ingredients and cooking method),
  "health_verdict": "string (One of: 'Nutritious' for 80-100, 'Balanced' for 60-79, 'Moderate' for 40-59, 'Indulgent' for 1-39)",
  "health_rationale": "string (A crisp, concise 1-2 sentences strictly under 35 words explaining why the recipe earned this score number)",
  "health_breakdown": {
    "positives": ["string", "string"],
    "cooking_impact": "string (1 concise sentence on how the cooking method affected score)",
    "macros": {
      "calories": integer (estimated total kcal per serving),
      "protein_g": number (estimated grams of protein per serving),
      "carbs_g": number (estimated grams of carbohydrates per serving),
      "fat_g": number (estimated grams of fat per serving)
    }
  }
}

Classification Guidelines:
- Cuisine: Make wide umbrella picks. For example: soy sauce/ginger -> 'asian', oregano/feta/olive oil -> 'greek' or 'mediterranean', cumin/chili -> 'mexican', pasta/parmesan -> 'italian', dill/salmon -> 'nordic'. Do not invent crossover or hyphenated cuisines.
- Health Index: Score based on nutrient density (whole grains, vegetables, lean protein, healthy fats vs. high sodium, sugar, saturated fats) and cooking technique (fresh/steamed/baked vs. deep-fried/excess oil).
- Ingredient groups: keep the recipe's own sections ("For the sauce", "Salad") as separate groups, in order, with the heading as the name (drop "For the"). A recipe with no sections is exactly one group with name null. Never invent groups.
- Multiple photos are ONE recipe: return exactly one JSON object, never an array.
- Return ONLY valid JSON. No conversational intro or markdown outside JSON.`;

// Models return quantities as numbers and fields as null; treat both as strings.
const looseString = z.preprocess((v) => (v == null ? "" : typeof v === "number" ? String(v) : v), z.string());

const macros = z.object({ calories: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() });

const RecipeSchema = z.object({
  name: looseString.default(""),
  serves: z.number().nullable().optional().catch(null),
  cuisine: z.string().nullable().optional(),
  cooking_method: z.string().nullable().optional(),
  recipe_kind: z.string().nullable().optional(),
  effort: z.number().nullable().optional().catch(null),
  ingredient_groups: z.array(z.object({
    name: z.string().nullable().optional().transform((n) => n?.trim() || null),
    ingredients: z.array(z.object({ quantity: looseString, measurement: looseString, ingredient: looseString })).default([]),
  })).default([]).transform((groups) => groups.filter((g) => g.ingredients.length > 0)),
  instructions: z.array(z.string()).default([]),
  health_score: z.number().nullable().optional().catch(null),
  health_verdict: z.string().nullable().optional(),
  health_rationale: z.string().nullable().optional(),
  health_breakdown: z.object({
    positives: z.array(z.string()).default([]),
    cooking_impact: z.string().default(""),
    macros: macros.nullable().optional().catch(undefined),
  }).nullable().optional().catch(null),
});

/** The groups in a reply; a flat "ingredients" list (the older shape) is one unnamed group. */
function groupsOf(o: any): unknown[] {
  if (Array.isArray(o?.ingredient_groups)) return o.ingredient_groups;
  if (Array.isArray(o?.ingredients) && o.ingredients.length > 0) return [{ name: null, ingredients: o.ingredients }];
  return [];
}

/** The model sometimes answers one entry per photo: merge them into one recipe. */
function merge(items: any[]): Record<string, unknown> {
  const objs = items.filter((i) => i && typeof i === "object" && !Array.isArray(i));
  const merged: Record<string, unknown> = { ...(objs[0] ?? {}) };
  merged.ingredient_groups = objs.flatMap(groupsOf);
  merged.instructions = objs.flatMap((o) => (Array.isArray(o.instructions) ? o.instructions : []));
  for (const o of objs) for (const [k, v] of Object.entries(o)) if (merged[k] == null && v != null) merged[k] = v;
  return merged;
}

function toRecipe(content: string) {
  let data = parseModelJson(content);
  if (Array.isArray(data)) data = merge(data);
  else if (data && Array.isArray(data.recipes)) data = merge(data.recipes);
  else if (data && typeof data === "object") data = { ...data, ingredient_groups: groupsOf(data) };
  else return null;
  const parsed = RecipeSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export const parseRecipeBody = z.object({
  images: z.array(z.object({
    data: z.string().min(1).max(20_000_000),
    mime_type: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic"]).optional(),
  })).min(1, "Add at least one photo.").max(10),
});

export async function parseRecipe(images: z.infer<typeof parseRecipeBody>["images"]) {
  const user: UserContent = [
    { type: "text", text: "Analyze the provided photo(s) and extract the recipe." },
    ...images.map((img) => ({ type: "image_url" as const, image_url: { url: `data:${img.mime_type ?? "image/jpeg"};base64,${img.data}` } })),
  ];
  const recipe = await chatJson({
    feature: "parse-recipe",
    system: SYSTEM_PROMPT,
    user,
    parse: toRecipe,
    log: { type: "recipe_parse", entityId: NIL_UUID, prompt: `[${images.length} image(s) provided]` },
  });

  const score = recipe.health_score == null ? null : Math.max(1, Math.min(100, Math.round(recipe.health_score)));
  const verdict = recipe.health_verdict && VERDICTS.includes(recipe.health_verdict)
    ? recipe.health_verdict
    : score == null ? null : verdictFor(score);
  const terms = await resolveTerms(recipe);
  return {
    ...recipe,
    health_score: score,
    health_verdict: verdict,
    recipe_kind: terms.recipeKind?.name ?? recipe.recipe_kind ?? null,
    recipe_kind_id: terms.recipeKind?.id ?? null,
    cooking_method: terms.cookingMethod?.name ?? recipe.cooking_method ?? null,
    cooking_method_id: terms.cookingMethod?.id ?? null,
    cuisine: terms.cuisine?.slug ?? recipe.cuisine ?? null,
    cuisine_id: terms.cuisine?.id ?? null,
  };
}

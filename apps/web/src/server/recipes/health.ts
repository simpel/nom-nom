import { z } from "zod";
import { chatJson, NIL_UUID } from "./ai-client";
import { resolveTerms } from "./taxonomy";
import { ingredientGroupsText, parseModelJson, VERDICTS, verdictFor, type IngredientGroup } from "./text";

/** Port of the analyze-recipe-health edge function's model call. */

const SYSTEM_PROMPT = `You are an expert nutritional scientist and recipe profiler.
Evaluate the healthiness of this recipe based on validated nutritional profiling principles (such as Tufts Food Compass, Nutri-Score, and Healthy Cooking Index).

Assessment Framework:
1. Ingredients Assessment:
   - Positive points (+): Whole vegetables, leafy greens, legumes, whole grains, lean proteins (poultry, fish, tofu), healthy fats (olive/rapeseed oil, nuts, seeds), high fiber, antioxidant herbs & spices.
   - Negative points (-): High saturated fats (butter, heavy cream, fatty processed meats), refined sugars/syrups, high sodium/salt, ultra-processed items.
2. Cooking Method Impact:
   - Beneficial (+): Raw/fresh, steaming, light grilling, baking, gentle boiling/poaching, light sautéing.
   - Detrimental (-): Deep-frying, heavy pan-frying in excess fat, deep charring/burning, prolonged boiling that leaches micronutrients.
   Example: Lean chicken steamed or baked scores much higher than deep-fried chicken.

Score Scale (1 to 100):
- 80-100: "Nutritious" (High nutrient density, whole foods, minimal unhealthy fats/sugar)
- 60-79: "Balanced" (Good everyday meal, well-rounded macronutrients)
- 40-59: "Moderate" (Enjoyable, but higher in sodium, refined carbs, or calories)
- 1-39: "Indulgent" (Rich comfort food, treat, or deep-fried / high-sugar meal)

3. Ingredient Normalization:
   Reduce this recipe's ingredient list to a short list of core ingredient categories — the
   general food each ingredient line is, stripped of quantity, prep, and cut/variety detail.
   Merge synonyms and variants under one canonical, singular, lowercase category name so the
   same category is reused consistently across different recipes (e.g. "boneless chicken
   thighs", "chicken breast", and "chicken cutlets" all become "chicken"; "extra virgin olive
   oil" becomes "olive oil"; "grated parmesan" becomes "parmesan"). Skip ubiquitous seasonings
   that don't distinguish one recipe's flavor from another (salt, pepper, water, cooking oil in
   general). Aim for the ingredients most likely to actually drive whether someone likes or
   dislikes the recipe: proteins, distinctive vegetables/produce, dairy, and strong flavor
   drivers (garlic, chili, specific herbs/spices). One category per distinct ingredient — do
   not list the same category twice.

4. Culinary Recipe Kind:
   Freely determine the culinary kind/format of this recipe (e.g. 'stew', 'casserole', 'soup', 'bbq', 'pasta', 'pizza', 'curry', 'salad', 'roast', 'stir-fry', 'sandwich', 'pie', 'tacos', 'risotto', etc. Do NOT restrict yourself to these examples). Propose the most authentic culinary descriptor in English.

5. Primary Cooking Method:
   Identify the primary cooking method (e.g. 'baking', 'grilling', 'slow_cooking', 'roasting', 'steaming', 'frying', 'sauteing', 'simmering', 'raw_cured', 'smoking'). If none clearly dominates, set to null.

6. Culinary Tradition (Cuisine):
   Identify the culinary tradition with a wide, canonical category (e.g. 'asian', 'mexican', 'italian', 'nordic', 'mediterranean', 'indian', 'middle_eastern', 'american', 'french', 'japanese', 'thai', 'korean', 'greek', 'spanish', 'chinese', 'vietnamese', 'moroccan'). Never use compound, crossover, or hyperspecific variants (e.g. use 'mexican', NEVER 'mexican crossover' or 'mexican/south american'). If no specific kitchen clearly fits, set to null.

Return a single JSON object matching this schema:
{
  "health_score": integer (1-100),
  "health_verdict": "string (One of: 'Nutritious', 'Balanced', 'Moderate', 'Indulgent')",
  "health_rationale": "string (A crisp, concise 1-2 sentences strictly under 35 words explaining why the recipe earned this score number)",
  "health_breakdown": {
    "positives": ["string (key nutritional strength, 2-5 words)", "string (key nutritional strength)"],
    "considerations": ["string (what holds the score back, 2-5 words, e.g. 'Salt from the cheese')", "string"],
    "cooking_impact": "string (1 concise sentence on how the cooking/prep method influenced the score)",
    "macros": {
      "calories": integer (estimated total kcal per serving),
      "protein_g": number (estimated grams of protein per serving),
      "carbs_g": number (estimated grams of carbohydrates per serving),
      "fat_g": number (estimated grams of fat per serving)
    }
  },
  "canonical_ingredients": ["string (lowercase, singular core ingredient category)", "..."],
  "recipe_kind": "string or null (culinary format/kind of the recipe)",
  "cooking_method": "string or null (primary cooking method)",
  "cuisine": "string or null (wide umbrella culinary tradition)"
}

Return ONLY valid JSON without conversational text or markdown code fence blocks outside JSON.`;

const HealthSchema = z.object({
  health_score: z.number().min(1).max(100).transform(Math.round),
  health_verdict: z.string(),
  health_rationale: z.string(),
  health_breakdown: z.object({
    positives: z.array(z.string()),
    considerations: z.array(z.string()).default([]),
    cooking_impact: z.string(),
    macros: z.object({ calories: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() }),
  }),
  canonical_ingredients: z.array(z.string()).default([]),
  recipe_kind: z.string().nullable().optional(),
  cooking_method: z.string().nullable().optional(),
  cuisine: z.string().nullable().optional(),
});

export type HealthInput = { recipeId?: string; name: string; groups: IngredientGroup[]; instructions: string[] };

export async function analyzeHealth(input: HealthInput) {
  const steps = input.instructions.join("\n1. ");
  const prompt = `Recipe Name: ${input.name}

Ingredients:
${ingredientGroupsText(input.groups)}

Cooking Instructions:
1. ${steps || "No specific instructions provided."}`;

  const result = await chatJson({
    feature: "analyze-recipe-health",
    system: SYSTEM_PROMPT,
    user: prompt,
    parse: (content) => HealthSchema.safeParse(parseModelJson(content)).data ?? null,
    log: { type: "recipe_health", entityId: input.recipeId ?? NIL_UUID, prompt },
  });
  const verdict = VERDICTS.includes(result.health_verdict) ? result.health_verdict : verdictFor(result.health_score);
  const terms = await resolveTerms(result);
  return {
    ...result,
    health_verdict: verdict,
    recipe_kind: terms.recipeKind?.name ?? result.recipe_kind ?? null,
    recipe_kind_id: terms.recipeKind?.id ?? null,
    cooking_method: terms.cookingMethod?.name ?? result.cooking_method ?? null,
    cooking_method_id: terms.cookingMethod?.id ?? null,
    cuisine: terms.cuisine?.slug ?? result.cuisine ?? null,
    cuisine_id: terms.cuisine?.id ?? null,
  };
}

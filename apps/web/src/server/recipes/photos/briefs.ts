import { chatJson } from "../ai-client";
import { flattenIngredients, ingredientLine, parseModelJson, type IngredientGroup } from "../text";

/**
 * The text step before a photo is drawn: a recipe becomes a food description
 * (port of _shared/photos/briefs.ts). Falls back to generic text when the
 * model fails, so a photo is still made.
 */

export type RecipeBrief = { dish: string; elements: string; garnish: string; beverage: string };

const SYSTEM_PROMPT = `You are an expert culinary food stylist and photography art director.
Analyze the following recipe details provided by the user:

Rules:
1. Input Resolution: If only dish or cuisine is provided, automatically select an iconic, visually distinct dish with 2–3 textured components and a classic garnish.
2. One serving of one dish, generously portioned.
3. Describe only the food itself (components, textures, colours, garnish). Never mention plates, the table, props, the camera or lighting; the photo brief sets those.
4. Pick one drink that suits the dish and its cuisine, described as it looks from above in its glass or cup (e.g. "a stemmed glass of chilled white wine", "a tumbler of sparkling water with a lemon slice", "a small cup of green tea").
5. Identify:
   - resolved_dish: Name of the dish (e.g. "Crispy Pan-Seared Salmon").
   - resolved_elements: 2 to 3 textured components reflecting the ingredients and cooking method (e.g. "a golden seared salmon fillet with flaky layers, accompanied by charred tender asparagus spears and silky parsnip puree").
   - resolved_garnish: Classic culinary garnish (e.g. "a delicate drizzle of extra virgin olive oil and micro-chives").
   - resolved_beverage: The drink from rule 4.

Return ONLY valid JSON matching:
{
  "resolved_dish": "string",
  "resolved_elements": "string",
  "resolved_garnish": "string",
  "resolved_beverage": "string"
}`;

export async function resolveRecipeBrief(input: {
  name: string;
  cuisine: string | null;
  groups: IngredientGroup[];
  instructions: string[];
}): Promise<RecipeBrief> {
  const ingredients = flattenIngredients(input.groups).map(ingredientLine).filter(Boolean).join(", ");
  const user = `Recipe Name: ${input.name || "Untitled Recipe"}
Cuisine: ${input.cuisine || "Unspecified"}
Ingredients: ${ingredients || "None specified"}
Cooking Method / Instructions: ${input.instructions.filter(Boolean).join(" ") || "None specified"}`;

  const brief: RecipeBrief = {
    dish: input.name || "Gourmet Dish",
    elements: "succulent main dish with complementary roasted textures",
    garnish: "a delicate garnish of fresh microgreens",
    beverage: "a tumbler of sparkling water with a slice of lemon",
  };
  try {
    const parsed = await chatJson({
      feature: "recipe-photo-brief",
      system: SYSTEM_PROMPT,
      user,
      parse: (content) => parseModelJson(content) as Record<string, string> | null,
    });
    if (parsed.resolved_dish) brief.dish = parsed.resolved_dish;
    if (parsed.resolved_elements) brief.elements = parsed.resolved_elements;
    if (parsed.resolved_garnish) brief.garnish = parsed.resolved_garnish;
    if (parsed.resolved_beverage) brief.beverage = parsed.resolved_beverage;
  } catch (error) {
    console.warn("[recipes] photo brief fallback used", error);
  }
  return brief;
}

import { chatJson } from "@/server/recipes/ai-client";
import { parseModelJson } from "@/server/recipes/text";

/**
 * The text step before a category photo is drawn (port of resolveCategoryBrief
 * in _shared/photos/briefs.ts): 3 to 4 signature dishes and their vessels.
 * Falls back to generic text when the model fails, so a photo is still made.
 */

export type CategoryBrief = { category: string; dishes: string; vessels?: string };

const SYSTEM_PROMPT = `You are an expert culinary director and food photographer art director.
Analyze the culinary category / kitchen provided by the user:

Rules:
1. Category Spread: Select 3 to 4 iconic, visually complementary dishes representing the authentic culinary tradition of this kitchen/category.
2. Distinct Textures & Garnishes: Each dish should feature distinct textured components (e.g. braised, roasted, fresh, sauced) and classic culinary garnishes.
3. Category-Specific Traditional Vessels: If this culinary category has traditional, iconic plates or serving vessels strongly associated with its heritage (for example: a shallow rustic terracotta cazuela in Mexican or Spanish cuisine, a dark textured Japanese ceramic yakimono or tenmoku plate, an Indian hammered brass/earthenware handi, a Korean stone ttukbaegi bowl, or a French enameled cast-iron gratin dish), replace 1 or 2 of the plates in the picture with these authentic traditional vessels to better portray the category. The remaining dishes should stay on round stoneware coupe plates. If no unique traditional vessel is customary, use matching stoneware coupe plates throughout.
4. Strict Exclusion Rules: No Cutlery or Utensils (no forks, knives, spoons, chopsticks, skewers). No Table Props (no glasses, cups, napkins, ramekins, side bowls, condiment bottles, placemats). Never Render Empty Plates: every plate or vessel in the spread must be filled with food — no bare, unfilled, or empty dishware anywhere in frame.
5. In resolved_dishes, name each dish and its vessel, but never mention the table, props, the camera or lighting; the photo brief sets those.
6. Identify:
   - resolved_category: Canonical display name of the kitchen/category (e.g. "Mexican Kitchen").
   - resolved_dishes: A descriptive narrative detailing the 3 to 4 dishes plated across the spread, explicitly specifying the plate or vessel each dish is served on (e.g. "a central round stoneware coupe plate of slow-braised cochinita pibil; a second dish of charred street-style elote served in an authentic shallow rustic Mexican terracotta cazuela; and a third coupe plate of fresh citrus ceviche").
   - vessels_narrative: Concise summary of the plating vessels (e.g. "two round stoneware coupe plates and one traditional rustic Mexican terracotta cazuela").

Return ONLY valid JSON matching:
{
  "resolved_category": "string",
  "resolved_dishes": "string",
  "vessels_narrative": "string"
}`;

export async function resolveCategoryBrief(categoryName: string): Promise<CategoryBrief> {
  const brief: CategoryBrief = {
    category: `${categoryName} Kitchen`,
    dishes:
      "a central coupe plate with iconic regional main course, flanked by two complementary coupe plates of authentic side dishes and specialties",
  };
  try {
    const parsed = await chatJson({
      feature: "recipe-photo-brief",
      system: SYSTEM_PROMPT,
      user: `Category: ${categoryName}`,
      parse: (content) => parseModelJson(content) as Record<string, string> | null,
    });
    if (parsed.resolved_category) brief.category = parsed.resolved_category;
    if (parsed.resolved_dishes) brief.dishes = parsed.resolved_dishes;
    if (parsed.vessels_narrative) brief.vessels = parsed.vessels_narrative;
  } catch (error) {
    console.warn("[generate-category-photo] brief fallback used", error);
  }
  return brief;
}

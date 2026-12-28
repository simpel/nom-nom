import { z } from "zod";
import { Prisma, prisma } from "@nom-nom/db";
import { chatJson } from "@/server/recipes/ai-client";
import { asGroups, flattenIngredients, ingredientLine, parseModelJson, type IngredientGroup } from "@/server/recipes/text";

/**
 * Port of functions/analyze-recipe-steps, for cook mode: per instruction step,
 * the minutes it waits on (or null) and the indexes of the ingredients it
 * uses, saved as recipes.instruction_details. Queued when a recipe is created
 * or its ingredients or instructions change.
 */

const data = z.object({ recipeId: z.uuid() });

const SYSTEM_PROMPT = `You prepare recipes for a step-by-step cook mode.

For every numbered instruction step, return:
- "minutes": the time the cook waits on in that step (roasting, simmering, resting, marinating, boiling pasta). An integer, or null when the step is hands-on with no wait. Use the time the step states; if it gives a range, use the upper bound; if it says "until golden" with no time, estimate a typical integer.
- "ingredients": the indexes (0-based, the numbers in the ingredient list; group headings like "Sauce:" are not numbered) of the ingredients first added or used in that step. An ingredient may appear in more than one step only if it is split across them (e.g. oil used twice). When a step refers to ingredients without naming them ("add the spices", "the remaining ingredients", "the dressing ingredients"), list each ingredient it means. Every ingredient is used in at least one step. A step that uses none (preheating the oven, resting, serving) gets []. Never invent indexes.

Return exactly one entry per instruction step, in order, as:
{ "steps": [ { "minutes": 20, "ingredients": [0, 4] }, { "minutes": null, "ingredients": [] } ] }

Return ONLY valid JSON.`;

const reply = z.object({
  steps: z.array(
    z.object({
      minutes: z.number().nullable().optional(),
      ingredients: z.array(z.number()).default([]),
    }),
  ),
});

export type StepDetail = { minutes: number | null; ingredients: number[] };

/** The groups as prompt text with each line numbered by its flat index ("0. 500 g flour"). */
export function numberedIngredients(groups: IngredientGroup[]): string {
  let index = 0;
  return groups
    .map((g) => {
      const lines = g.ingredients.map((ing) => `${index++}. ${ingredientLine(ing)}`);
      const name = g.name?.trim();
      return name ? [`${name}:`, ...lines].join("\n") : lines.join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** One entry per instruction, indexes in range and unique, minutes a positive integer or null. */
export function normalizeSteps(parsed: z.infer<typeof reply>, stepCount: number, ingredientCount: number): StepDetail[] {
  return Array.from({ length: stepCount }, (_, i) => {
    const step = parsed.steps[i];
    const minutes = step?.minutes != null && step.minutes > 0 ? Math.round(step.minutes) : null;
    const used = (step?.ingredients ?? []).map((n) => Math.round(n)).filter((n) => n >= 0 && n < ingredientCount);
    return { minutes, ingredients: [...new Set(used)] };
  });
}

export async function run(input: Record<string, unknown>): Promise<void> {
  const { recipeId } = data.parse(input);
  const recipe = await prisma.recipe.findUnique({ where: { id: recipeId } });
  if (!recipe || recipe.isDeleted) return;
  // Only update the row if what was analysed is still what it holds; a newer job handles a change.
  const unchanged = { id: recipe.id, instructions: { equals: recipe.instructions }, ingredientGroups: { equals: recipe.ingredientGroups ?? [] } };

  const instructions = recipe.instructions.map((s) => s.trim()).filter(Boolean);
  if (!recipe.name || !instructions.length) {
    // No steps left: drop details that would point at steps that are gone.
    if (recipe.instructionDetails !== null) {
      await prisma.recipe.updateMany({ where: unchanged, data: { instructionDetails: Prisma.DbNull } });
    }
    return;
  }

  const groups = asGroups(recipe.ingredientGroups);
  const ingredientCount = flattenIngredients(groups).length;
  const steps = instructions.map((s, i) => `${i + 1}. ${s}`).join("\n");
  const user = `Recipe: ${recipe.name}\n\nIngredients:\n${numberedIngredients(groups) || "(none listed)"}\n\nSteps:\n${steps}`;

  const parsed = await chatJson({
    feature: "analyze-recipe-steps",
    system: SYSTEM_PROMPT,
    user,
    attempts: 2,
    parse: (content) => {
      const result = reply.safeParse(parseModelJson(content));
      return result.success ? result.data : null;
    },
    log: { type: "recipe_steps", entityId: recipe.id, prompt: user },
  });

  const details = normalizeSteps(parsed, instructions.length, ingredientCount);
  await prisma.recipe.updateMany({ where: unchanged, data: { instructionDetails: details } });
}

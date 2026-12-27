import { Prisma, prisma } from "@nom-nom/db";
import { z } from "zod";
import { flattenIngredients } from "@/lib/ingredients";
import { featureModel } from "@/server/api/openai";
import { chatJson, loggedGeneration } from "./ai";
import { HealthAnalysis, Recommendation, cuisineCounts, errorMessage, linkRecommendations, type InsightResult } from "./insight-common";
import { PROFILE_INSIGHT_SYSTEM_PROMPT } from "./prompts";

const InsightSchema = z.object({
  summary_sentence: z.string(),
  recommendations: z.array(Recommendation),
  top_ingredients: z.array(z.string()).optional(),
  ways_of_cooking: z.array(z.string()).optional(),
  health_analysis: HealthAnalysis.optional(),
});

const recipeFields = { name: true, cuisine: true, ingredientGroups: true } as const;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ingredientNames = (groups: unknown) => flattenIngredients(groups as any).map((i) => i.ingredient);

/**
 * Writes one person's taste profile (profile_insights) with the
 * `profile-insights` model, from the meals they logged and the meals they
 * rated (40 of each, newest first).
 */
export async function generateProfileInsight(profileId: string): Promise<InsightResult> {
  const profile = await prisma.profile.findUnique({ where: { id: profileId }, select: { displayName: true, firstName: true } });
  if (!profile) return { success: false, error: "Profile not found", status: 404 };

  const [logged, rated] = await Promise.all([
    prisma.meal.findMany({ where: { createdBy: profileId }, orderBy: { eatenOn: "desc" }, take: 40, select: { recipe: { select: recipeFields } } }),
    prisma.mealRating.findMany({
      where: { raterId: profileId },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { score: true, meal: { select: { recipe: { select: recipeFields } } } },
    }),
  ]);
  const recentMeals = [
    ...logged.map(({ recipe }) => ({ name: recipe.name, cuisine: recipe.cuisine, ingredients: ingredientNames(recipe.ingredientGroups), user_score: null as number | null })),
    ...rated.map(({ score, meal: { recipe } }) => ({ name: recipe.name, cuisine: recipe.cuisine, ingredients: ingredientNames(recipe.ingredientGroups), user_score: Number(score) })),
  ];
  if (!recentMeals.length) return { success: false, error: "Not enough meal history to generate an insight", status: 400 };

  try {
    const model = await featureModel("profile-insights", "text");
    const context = { user_name: profile.displayName || profile.firstName || "This user", recent_meals: recentMeals, top_cuisines: cuisineCounts(recentMeals) };
    const prompt = `Data:\n${JSON.stringify(context)}`;
    const content = await loggedGeneration({ type: "profile_insight", entityId: profileId, prompt, model }, () =>
      chatJson(model, PROFILE_INSIGHT_SYSTEM_PROMPT, prompt, 0.7),
    );
    const insight = InsightSchema.parse(JSON.parse(content));
    await linkRecommendations(insight.recommendations);

    const data = {
      summarySentence: insight.summary_sentence,
      recommendations: insight.recommendations,
      topIngredients: insight.top_ingredients ?? [],
      waysOfCooking: insight.ways_of_cooking ?? [],
      healthAnalysis: insight.health_analysis ?? Prisma.JsonNull,
    };
    await prisma.profileInsight.upsert({ where: { profileId }, create: { profileId, ...data }, update: data });
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

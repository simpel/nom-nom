import { Prisma, prisma } from "@nom-nom/db";
import { z } from "zod";
import { flattenIngredients } from "@/lib/ingredients";
import { featureModel } from "@/server/api/openai";
import { chatJson, loggedGeneration } from "./ai";
import { HealthAnalysis, Recommendation, cuisineCounts, errorMessage, linkRecommendations, type InsightResult } from "./insight-common";
import { PARTY_INSIGHT_SYSTEM_PROMPT } from "./prompts";

const InsightSchema = z.object({
  summary_sentence: z.string(),
  recommendations: z.array(Recommendation),
  top_ingredients: z.array(z.string()).optional().default([]),
  ways_of_cooking: z.array(z.string()).optional().default([]),
  health_analysis: HealthAnalysis.optional().nullable(),
  member_matches: z.array(z.object({
    member_id: z.string().optional().nullable(),
    member_name: z.string(),
    explanation: z.string(),
  })).optional().default([]),
});

/** What the model is told about a party: its last 30 meals with scores per member, cuisines and members. */
async function partyContext(party: { id: string; name: string }) {
  const [links, members] = await Promise.all([
    prisma.mealParty.findMany({
      where: { partyId: party.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        meal: {
          select: {
            recipe: { select: { name: true, cuisine: true, ingredientGroups: true } },
            ratings: { select: { raterId: true, eaterId: true, score: true } },
          },
        },
      },
    }),
    prisma.partyMember.findMany({ where: { partyId: party.id }, select: { user: { select: { id: true, displayName: true } } } }),
  ]);
  const nameById = new Map(members.map((m) => [m.user.id, m.user.displayName]));

  const recentMeals = links.map(({ meal }) => {
    const scores = meal.ratings.map((r) => Number(r.score)); // 0..1 from every answer
    const memberRatings: Record<string, number> = {};
    for (const r of meal.ratings) {
      const name = r.raterId ? nameById.get(r.raterId) : undefined;
      if (name !== undefined) memberRatings[name] = Number(r.score);
    }
    return {
      name: meal.recipe.name,
      cuisine: meal.recipe.cuisine,
      avg_score: scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)) : null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ingredients: flattenIngredients(meal.recipe.ingredientGroups as any).map((i) => i.ingredient),
      member_ratings: memberRatings,
    };
  });

  return {
    party_name: party.name,
    recent_meals: recentMeals,
    top_cuisines: cuisineCounts(recentMeals),
    members: members.map((m) => ({ id: m.user.id, name: m.user.displayName })),
  };
}

/**
 * Writes a party's taste profile (party_insights) with the `party-insights`
 * model. Skips a party whose insight is newer than its last change unless
 * `force`.
 */
export async function generatePartyInsightsForParty(partyId: string, options: { force?: boolean } = {}): Promise<InsightResult> {
  const party = await prisma.party.findUnique({ where: { id: partyId }, select: { id: true, name: true, updatedAt: true, insight: { select: { updatedAt: true } } } });
  if (!party) return { success: false, error: "Party not found", status: 404 };

  const isStale = !party.insight || party.updatedAt > party.insight.updatedAt;
  if (!isStale && !options.force) return { success: true, skipped: true };

  try {
    const model = await featureModel("party-insights", "text");
    const prompt = `Data:\n${JSON.stringify(await partyContext(party))}`;
    const content = await loggedGeneration({ type: "party_insight", entityId: party.id, prompt, model }, () =>
      chatJson(model, PARTY_INSIGHT_SYSTEM_PROMPT, prompt, 0.5),
    );
    const insight = InsightSchema.parse(JSON.parse(content));
    await linkRecommendations(insight.recommendations);

    const data = {
      summarySentence: insight.summary_sentence,
      recommendations: insight.recommendations,
      topIngredients: insight.top_ingredients,
      waysOfCooking: insight.ways_of_cooking,
      healthAnalysis: insight.health_analysis ?? Prisma.JsonNull,
      memberMatches: insight.member_matches,
    };
    await prisma.partyInsight.upsert({ where: { partyId: party.id }, create: { partyId: party.id, ...data }, update: data });
    return { success: true };
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
}

/** Regenerates up to `batchLimit` parties whose insight is missing or older than their last change. */
export async function processStalePartyInsights(options: { batchLimit?: number; force?: boolean } = {}) {
  const stale = await prisma.$queryRaw<{ id: string }[]>`
    select p.id from parties p left join party_insights i on i.party_id = p.id
    where i.id is null or p.updated_at > i.updated_at
    order by p.updated_at desc
    limit ${options.batchLimit || 5}`;

  let updated = 0, skipped = 0, errors = 0;
  for (const { id } of stale) {
    const res = await generatePartyInsightsForParty(id, { force: options.force });
    if (!res.success) {
      errors++;
      console.error(`Failed to generate insights for party ${id}:`, res.error);
    } else if (res.skipped) skipped++;
    else updated++;
  }
  return { updated, skipped, errors };
}

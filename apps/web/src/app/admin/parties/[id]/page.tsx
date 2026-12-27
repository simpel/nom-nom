import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import { flavorProfile as loadFlavorProfile } from '@/server/admin/flavor-profile'
import { suggestRecipesForParty } from '@/server/admin/party-suggestions'
import { asRow, generationLogs, isoDate } from '@/server/admin/rows'
import PartyDetailClient from './PartyDetailClient'

export default async function PartyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()

  const { id } = await params;

  const partyRow = await prisma.party.findUnique({ where: { id } }).catch(() => null)
  if (!partyRow) {
    return <div className="p-8">Party not found</div>
  }
  const party = asRow(partyRow)

  const [memberRows, insightRow, mealLinks, flavorProfile, recipeSuggestions, logs] = await Promise.all([
    prisma.partyMember.findMany({ where: { partyId: id }, select: { user: { select: { id: true, displayName: true } } } }),
    prisma.partyInsight.findUnique({ where: { partyId: id } }),
    prisma.mealParty.findMany({
      where: { partyId: id },
      orderBy: { createdAt: 'desc' },
      select: {
        meal: {
          select: {
            id: true, eatenOn: true, effort: true, repeatDesire: true,
            recipe: { select: { id: true, name: true, cuisine: true, effort: true, healthScore: true } },
            ratings: { select: { score: true, raterId: true, eaterId: true } },
          },
        },
      },
    }),
    loadFlavorProfile('party', id),
    suggestRecipesForParty(id, 5),
    generationLogs(id),
  ])

  const members = memberRows.map(m => ({ id: m.user.id, display_name: m.user.displayName }))
  const insight = insightRow ? asRow(insightRow) : null
  const meals = mealLinks.map(({ meal: { recipe, ratings, eatenOn, ...meal } }) => ({
    ...asRow(meal),
    eaten_on: isoDate(eatenOn),
    recipes: asRow(recipe),
    meal_ratings: asRow(ratings),
  }));

  // --- Calculate Advanced Metrics ---
  
  // 1. Effort vs Reward
  const effortStats: any = {
    0: { score: 0, count: 0, label: '0–15m' },
    1: { score: 0, count: 0, label: '15–30m' },
    2: { score: 0, count: 0, label: '30–60m' },
    3: { score: 0, count: 0, label: '60m+' }
  }
  
  // 2. Member Taste Stats (own rating vs. that meal's consensus average, in chronological order)
  const memberRatings: Record<string, Record<string, number>> = {}; // mealId -> { memberId: score }
  const memberTasteStats: Record<string, { eaten_on: string, userScore: number, mealAvgScore: number }[]> = {};

  // 4. Cuisine Stats
  const cuisineStats: Record<string, { count: number, scores: number[] }> = {};
  
  // 5. Rotation Hit Rate
  let rotationCount = 0;
  let stapleCount = 0;
  
  // 6. Health Balance
  const healthScores: number[] = [];

  const chartData = [...meals].reverse().map((m: any) => {
    let mealTotalScore = 0;
    let mealRatingCount = 0;
    
    // Member match gathering
    const mRatings: Record<string, number> = {};
    
    for (const r of (m.meal_ratings || [])) {
        const norm = Number(r.score); // meal_ratings.score: 0..1 from every answer
        mealTotalScore += norm;
        mealRatingCount++;
        
        const rater = r.rater_id || r.eater_id;
        if (rater) {
          mRatings[rater] = norm;
        }
    }
    
    if (mealRatingCount > 0) {
      memberRatings[m.id] = mRatings;
    }
    
    const avgScore = mealRatingCount > 0 ? (mealTotalScore / mealRatingCount) : null;

    if (avgScore !== null) {
      // Taste stats: each rater's score vs. this meal's consensus average
      for (const raterId in mRatings) {
        if (!memberTasteStats[raterId]) memberTasteStats[raterId] = [];
        memberTasteStats[raterId].push({ eaten_on: m.eaten_on, userScore: mRatings[raterId], mealAvgScore: avgScore });
      }

      // 1. Effort
      const effort = m.effort ?? m.recipes?.effort;
      if (effort !== null && effort !== undefined && effortStats[effort]) {
        effortStats[effort].score += avgScore;
        effortStats[effort].count += 1;
      }
      
      // 4. Cuisine
      const cuisine = m.recipes?.cuisine?.trim();
      if (cuisine) {
        if (!cuisineStats[cuisine]) cuisineStats[cuisine] = { count: 0, scores: [] };
        cuisineStats[cuisine].count += 1;
        cuisineStats[cuisine].scores.push(avgScore);
      }
    }
    
    // 5. Rotation
    if (m.repeat_desire !== null && m.repeat_desire !== undefined) {
      rotationCount++;
      if (m.repeat_desire === 2) stapleCount++; // 2 = staple
    }
    
    // 6. Health
    if (m.recipes?.health_score) {
      healthScores.push(m.recipes.health_score);
    }
    
    return {
      date: new Date(m.eaten_on).toLocaleDateString(),
      score: avgScore !== null ? avgScore * 100 : 0
    }
  }).filter(Boolean) || []

  // Compile Effort
  const effortMetrics = Object.values(effortStats).map((e: any) => ({
    label: e.label,
    avg: e.count > 0 ? Math.round((e.score / e.count) * 100) : null,
    count: e.count
  })).filter(e => e.count > 0);

  // Compile Taste Stats: per-member match (own rating vs. recipe consensus) and trend (own avg, early vs. late)
  const TREND_THRESHOLD = 0.05; // normalized-score delta (out of 1.0) to call it up/down vs flat
  const tasteStats = [];
  for (const member of members) {
    const ratings = memberTasteStats[member.id] || [];
    if (ratings.length < 3) continue; // not enough rated meals to mean anything

    const avgDiff = ratings.reduce((sum, r) => sum + Math.abs(r.userScore - r.mealAvgScore), 0) / ratings.length;
    const matchScore = Math.round((1.0 - avgDiff) * 100);

    let trend: 'up' | 'down' | 'flat' | null = null;
    let trendDelta: number | null = null;
    if (ratings.length >= 4) {
      // ratings are already in chronological order (meals were processed oldest-first)
      const half = Math.floor(ratings.length / 2);
      const earlyAvg = ratings.slice(0, half).reduce((a, r) => a + r.userScore, 0) / half;
      const lateAvg = ratings.slice(-half).reduce((a, r) => a + r.userScore, 0) / half;
      const delta = lateAvg - earlyAvg;
      trend = delta > TREND_THRESHOLD ? 'up' : delta < -TREND_THRESHOLD ? 'down' : 'flat';
      trendDelta = Math.round(delta * 100);
    }

    const matchInsight = (insight?.member_matches || []).find((m: any) => m.member_id === member.id || m.member_name === member.display_name);

    tasteStats.push({
      member: member.display_name,
      score: matchScore,
      ratedMeals: ratings.length,
      trend,
      trendDelta,
      explanation: matchInsight?.explanation || null
    });
  }

  // Ingredient flavor profile over canonicalized ingredients (recipe_ingredients_canonical).
  const CATEGORY_LABELS: Record<string, string> = {
    spice: 'Spices', herb: 'Herbs', protein: 'Proteins', produce: 'Produce',
    dairy: 'Dairy', grain: 'Grains', condiment: 'Condiments', other: 'Other',
  }

  const byCategory: Record<string, any[]> = {}
  for (const entry of flavorProfile || []) {
    if (!byCategory[entry.category]) byCategory[entry.category] = []
    byCategory[entry.category].push(entry)
  }
  const ingredientsByCategory = Object.entries(byCategory)
    .map(([category, entries]) => ({
      category,
      label: CATEGORY_LABELS[category] || category,
      entries: entries.sort((a, b) => b.loved_pct - a.loved_pct),
    }))
    .sort((a, b) => b.entries.length - a.entries.length)

  // Compile Cuisine
  const cuisineMetrics = Object.entries(cuisineStats).map(([name, data]) => {
    const avg = data.scores.length > 0 ? data.scores.reduce((a,b)=>a+b,0)/data.scores.length : 0;
    return {
      name,
      count: data.count,
      avg: Math.round(avg * 100)
    }
  }).sort((a,b) => b.count - a.count);

  // Compile Health
  const avgHealth = healthScores.length > 0 ? Math.round(healthScores.reduce((a,b)=>a+b,0)/healthScores.length) : null;
  const indulgentCount = healthScores.filter(s => s < 40).length;
  const healthyCount = healthScores.filter(s => s >= 70).length;

  const advancedMetrics = {
    effort: effortMetrics,
    tasteStats: tasteStats.sort((a,b)=>b.score-a.score),
    ingredientsByCategory,
    cuisines: cuisineMetrics,
    rotation: {
      total: rotationCount,
      staples: stapleCount,
      hitRate: rotationCount > 0 ? Math.round((stapleCount / rotationCount) * 100) : 0
    },
    health: {
      avg: avgHealth,
      indulgent: indulgentCount,
      healthy: healthyCount,
      total: healthScores.length
    }
  };

  // Same staleness check the trigger-insight route uses to decide whether a
  // run is needed: has a member/meal/rating change (which bumps parties.updated_at)
  // happened since the insight was last generated?
  const insightNeedsRefresh = !insight || new Date(party.updated_at) > new Date(insight.updated_at)

  const combinedParty = {
    ...party,
    userCount: members?.length || 0,
    insight,
    insightNeedsRefresh,
    members,
    meals,
    chartData,
    logs,
    advancedMetrics,
    recipeSuggestions
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8 text-black">
      <div className="max-w-6xl mx-auto">
        <PartyDetailClient party={combinedParty} />
      </div>
    </div>
  )
}

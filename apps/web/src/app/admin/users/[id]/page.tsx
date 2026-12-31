import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import { flavorProfile as loadFlavorProfile } from '@/server/admin/flavor-profile'
import { asRow, generationLogs, isPro, isoDate } from '@/server/admin/rows'
import { startOfDay } from '@/server/recipes/daily-limit'
import UserDetailClient from './UserDetailClient'

const DAY_MS = 1000 * 60 * 60 * 24

// meal_ratings.score: 0..1 from every answer the rater gave.
function ratingScore(score: number | null | undefined) {
  return score == null ? null : score
}

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()

  const { id } = await params

  const row = await prisma.profile.findUnique({ where: { id }, include: { user: { select: { email: true } } } }).catch(() => null)
  if (!row) {
    return <div className="p-8">User not found</div>
  }
  const { user: account, ...profileRow } = row
  const profile = asRow(profileRow)

  const recipeFields = { name: true, cuisine: true, effort: true, healthScore: true } as const
  const [mealRows, ratingRows, partyMemberships, favoriteRows, insightRow, logs, flavor] = await Promise.all([
    prisma.meal.findMany({
      where: { createdBy: id },
      select: { id: true, eatenOn: true, recipe: { select: recipeFields } },
      orderBy: { eatenOn: 'desc' },
    }),
    prisma.mealRating.findMany({
      where: { raterId: id },
      select: { mealId: true, score: true, meal: { select: { recipe: { select: recipeFields }, ratings: { select: { score: true } } } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.partyMember.findMany({ where: { userId: id }, select: { joinedAt: true, party: { select: { id: true, name: true, isPublic: true } } } }),
    prisma.recipeFavorite.findMany({ where: { userId: id }, select: { recipe: { select: { id: true, name: true, cuisine: true } } } }),
    prisma.profileInsight.findUnique({ where: { profileId: id } }),
    generationLogs(id, 'profile_insight'),
    loadFlavorProfile('person', id),
  ])

  const loggedMeals = mealRows.map(m => ({ id: m.id, eaten_on: isoDate(m.eatenOn), recipes: m.recipe && { ...m.recipe, health_score: m.recipe.healthScore } }))
  const myRatings = ratingRows.map(r => ({ meal_id: r.mealId, score: Number(r.score), meals: { recipes: r.meal.recipe } }))
  const allRatingsOnThoseMeals = ratingRows.flatMap(r => r.meal.ratings.map(o => ({ meal_id: r.mealId, score: Number(o.score) })))
  const insight = insightRow ? asRow(insightRow) : null

  // --- Engagement & retention ---
  const mealCount = loggedMeals?.length || 0
  const eatenDates = (loggedMeals || []).map(m => m.eaten_on).sort()
  const firstMealDate = eatenDates[0] || null
  const lastMealDate = eatenDates[eatenDates.length - 1] || null
  const daysSinceLastMeal = lastMealDate ? Math.floor((Date.now() - new Date(lastMealDate).getTime()) / DAY_MS) : null
  const weeksActive = firstMealDate && lastMealDate
    ? Math.max(1, (new Date(lastMealDate).getTime() - new Date(firstMealDate).getTime()) / (DAY_MS * 7))
    : null
  const mealsPerWeek = weeksActive && mealCount > 0 ? Math.round((mealCount / weeksActive) * 10) / 10 : null

  const isOnboarded = !!profile.onboarding_completed_at
  const isAtRisk = isOnboarded && (daysSinceLastMeal === null || daysSinceLastMeal > 30)
  const engagement = {
    mealCount,
    firstMealDate,
    lastMealDate,
    daysSinceLastMeal,
    mealsPerWeek,
    isOnboarded,
    isAtRisk,
    healthScores: (loggedMeals || []).map(m => (m as any).recipes?.health_score).filter((s: any) => s != null)
  }

  // --- Taste profile & pickiness ---
  const consensusByMeal = new Map<string, number[]>()
  for (const r of allRatingsOnThoseMeals || []) {
    const norm = ratingScore(r.score)
    if (norm === null) continue
    const arr = consensusByMeal.get(r.meal_id) || []
    arr.push(norm)
    consensusByMeal.set(r.meal_id, arr)
  }

  const cuisineStats: Record<string, number[]> = {}
  const effortStats: Record<number, number[]> = {}
  const matchDiffs: number[] = []

  for (const r of myRatings || []) {
    const userScore = ratingScore(r.score)
    if (userScore === null) continue
    const recipe = (r as any).meals?.recipes
    if (!recipe) continue

    if (recipe.cuisine) {
      const key = recipe.cuisine.trim()
      if (!cuisineStats[key]) cuisineStats[key] = []
      cuisineStats[key].push(userScore)
    }
    if (recipe.effort !== null && recipe.effort !== undefined) {
      if (!effortStats[recipe.effort]) effortStats[recipe.effort] = []
      effortStats[recipe.effort].push(userScore)
    }

    const consensus = consensusByMeal.get(r.meal_id)
    if (consensus && consensus.length > 0) {
      const avg = consensus.reduce((a, b) => a + b, 0) / consensus.length
      matchDiffs.push(Math.abs(userScore - avg))
    }
  }

  const cuisineMetrics = Object.entries(cuisineStats)
    .map(([name, scores]) => ({
      name,
      avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100),
      count: scores.length
    }))
    .sort((a, b) => b.count - a.count)

  // Ingredient flavor profile over canonicalized ingredients (recipe_ingredients_canonical).
  const flavorProfile = flavor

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

  const effortLabels: Record<number, string> = { 0: 'Breeze (0-15m)', 1: 'Normal (15-30m)', 2: 'Project (30m+)' }
  const effortMetrics = Object.entries(effortStats).map(([effort, scores]) => ({
    label: effortLabels[Number(effort)] ?? effort,
    avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100),
    count: scores.length
  }))

  const pickiness = matchDiffs.length >= 3
    ? {
        matchScore: Math.round((1 - matchDiffs.reduce((a, b) => a + b, 0) / matchDiffs.length) * 100),
        ratedMeals: matchDiffs.length
      }
    : null

  const tasteProfile = {
    cuisines: cuisineMetrics,
    ingredientsByCategory,
    effort: effortMetrics,
    pickiness
  }

  // --- Subscription / misc ---

  const parties = partyMemberships.map(pm => ({
    id: pm.party.id,
    name: pm.party.name,
    isPublic: pm.party.isPublic,
    joinedAt: pm.joinedAt.toISOString()
  }))

  const insightNeedsRefresh = !insight || (lastMealDate && new Date(lastMealDate) > new Date(insight.updated_at))

  const combinedUser = {
    ...profile,
    email: account.email,
    isPro: isPro(row),
    aiLimits: {
      recipe: { limited: row.aiRecipeLimited, usedToday: !!row.aiRecipeUsedAt && row.aiRecipeUsedAt >= startOfDay() },
      photo: { limited: row.aiPhotoLimited, usedToday: !!row.aiPhotoUsedAt && row.aiPhotoUsedAt >= startOfDay() },
    },
    engagement,
    tasteProfile,
    parties,
    favorites: favoriteRows.map(f => f.recipe),
    insight,
    insightNeedsRefresh,
    logs
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8 text-black">
      <div className="max-w-6xl mx-auto">
        <UserDetailClient user={combinedUser} />
      </div>
    </div>
  )
}

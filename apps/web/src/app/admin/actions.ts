'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@nom-nom/db'
import { requireAdmin } from '@/lib/admin-auth'
import { backfillHealthScores, backfillRecipeEmbeddings } from '@/server/admin/backfills'
import { generatePartyInsightsForParty, processStalePartyInsights } from '@/server/admin/party-insights'
import { generateProfileInsight } from '@/server/admin/profile-insight'
import { DAILY_LIMITS, type DailyLimitKind } from '@/server/recipes/daily-limit'

// Each action runs the same server code as its /api/admin route.

export async function generatePartyInsightAction(partyId: string) {
  await requireAdmin()
  // A single explicit click always regenerates, even if nothing changed.
  const result = await generatePartyInsightsForParty(partyId, { force: true })
  if (!result.success) throw new Error(`Failed to generate insight: ${result.error}`)

  revalidatePath('/admin')
  revalidatePath(`/admin/parties/${partyId}`)
  return { success: true }
}

export async function generateAllPartiesInsightAction() {
  await requireAdmin()
  // No force: parties whose insight is already newer than their last data
  // change are skipped instead of re-running the (paid) AI prompt.
  const result = await processStalePartyInsights({ batchLimit: 10 })

  revalidatePath('/admin')
  return { success: true, updated: result.updated, skipped: result.skipped }
}

export async function generateProfileInsightAction(profileId: string) {
  await requireAdmin()
  const result = await generateProfileInsight(profileId)
  if (!result.success) throw new Error(result.error || 'Failed to generate insight')

  revalidatePath('/admin/users')
  revalidatePath(`/admin/users/${profileId}`)
  return { success: true }
}

/** Turns the one-a-day limit on AI recipes or AI photos on or off for one person. */
export async function setAiLimitAction(profileId: string, kind: DailyLimitKind, limited: boolean) {
  await requireAdmin()
  if (!Object.hasOwn(DAILY_LIMITS, kind)) throw new Error('Unknown limit')
  await prisma.profile.update({ where: { id: profileId }, data: { [DAILY_LIMITS[kind].limited]: limited === true } })

  revalidatePath(`/admin/users/${profileId}`)
  return { success: true }
}

export async function backfillRecipeEmbeddingsAction() {
  await requireAdmin()
  const result = await backfillRecipeEmbeddings()
  return { success: true, updated: result.updated, message: result.message }
}

export async function backfillHealthScoresAction() {
  await requireAdmin()
  const result = await backfillHealthScores({})

  revalidatePath('/admin/recipes')
  return { success: true, updated: result.updated, failed: result.failed, message: result.message }
}

export async function linkTaxonomyAction() {
  await requireAdmin()
  const result = await backfillHealthScores({ missingTaxonomy: true })

  revalidatePath('/admin/recipes')
  revalidatePath('/admin/rating-model', 'layout')
  return { success: true, updated: result.updated, failed: result.failed, message: result.message }
}

export async function generateRecipeHealthScoreAction(recipeId: string) {
  await requireAdmin()
  const result = await backfillHealthScores({ recipeId })
  if (!result.updated) throw new Error(result.error || result.message || 'Health score generation failed')

  revalidatePath(`/admin/recipes/${recipeId}`)
  revalidatePath('/admin/recipes')
  return { success: true }
}

'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import GenerationLogsClient from '@/components/admin/GenerationLogsClient'
import { generateProfileInsightAction } from '../../actions'
import { toast } from 'sonner'
import AiLimitsCard from './AiLimitsCard'

export default function UserDetailClient({ user }: { user: any }) {
  const router = useRouter()

  const handleGenerate = () => {
    toast.promise(
      generateProfileInsightAction(user.id),
      {
        loading: 'Generating insight...',
        success: 'Insight generated successfully!',
        error: (err) => `Failed to generate: ${err.message}`
      }
    )
  }

  const { engagement, tasteProfile, parties = [], favorites = [], insight, insightNeedsRefresh } = user

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-lg border">
        <div>
          <h1 className="text-3xl font-bold">
            {user.display_name || [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Unnamed'}
          </h1>
          <p className="text-gray-500 mt-1">{user.email || 'No email on file'}</p>
          <div className="flex items-center gap-2 mt-2">
            {user.isPro ? (
              <span className="text-gray-600 text-xs font-medium">
                Pro {user.subscription_expires_at && `until ${new Date(user.subscription_expires_at).toLocaleDateString()}`}
              </span>
            ) : (
              <span className="text-gray-600 text-xs font-medium">
                Free
              </span>
            )}
            {engagement.isAtRisk && (
              <span className="text-amber-700 text-xs font-medium">
                {engagement.daysSinceLastMeal == null ? 'Never logged a meal' : `No meal for ${engagement.daysSinceLastMeal} days`}
              </span>
            )}
            <span className="text-xs text-gray-400" suppressHydrationWarning>
              Joined {new Date(user.created_at).toLocaleDateString()}
            </span>
          </div>
        </div>
        <div className="flex gap-4">
          <button
            onClick={() => router.push('/admin/users')}
            className="px-4 py-2 border rounded-md hover:bg-gray-50 text-sm font-medium"
          >
            Back to Users
          </button>
          <button
            onClick={handleGenerate}
            className="bg-black text-white px-4 py-2 rounded-md hover:bg-gray-800 disabled:opacity-50 text-sm font-medium"
          >
            {insightNeedsRefresh ? 'Generate Insight' : 'Regenerate Insight'}
          </button>
        </div>
      </div>

      <AiLimitsCard userId={user.id} recipe={user.aiLimits.recipe} photo={user.aiLimits.photo} />

      {/* Engagement & Retention */}
      <div className="bg-white p-6 rounded-lg border space-y-4">
        <h2 className="text-xl font-semibold">Engagement & Retention</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Stat label="Meals logged" value={engagement.mealCount} />
          <Stat label="Meals / week" value={engagement.mealsPerWeek ?? 'None'} />
          <Stat
            label="Last active"
            value={engagement.lastMealDate ? new Date(engagement.lastMealDate).toLocaleDateString() : 'Never'}
          />
          <Stat label="Parties joined" value={parties.length} />
        </div>
        {!engagement.isOnboarded && (
          <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-md p-3">
            Onboarding not completed yet.
          </p>
        )}
        {engagement.isOnboarded && engagement.mealCount === 0 && (
          <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-md p-3">
            Onboarded but has never logged a meal.
          </p>
        )}
      </div>

      {/* Taste Profile & Pickiness */}
      <div className="bg-white p-6 rounded-lg border space-y-6">
        <h2 className="text-xl font-semibold">Taste Profile & Pickiness</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-gray-500">Pickiness</h3>
            {tasteProfile.pickiness ? (
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-2xl font-bold text-gray-800">{tasteProfile.pickiness.matchScore}%</p>
                  <p className="text-xs text-gray-400">
                    match with group consensus across {tasteProfile.pickiness.ratedMeals} rated meals
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-500">Not enough rated meals to calculate.</p>
            )}

            <h3 className="text-sm font-semibold text-gray-500 pt-2">Effort tolerance</h3>
            {tasteProfile.effort.length === 0 ? (
              <p className="text-sm text-gray-500">Not enough data.</p>
            ) : (
              <div className="space-y-2">
                {tasteProfile.effort.map((e: any, i: number) => (
                  <div key={i} className="flex justify-between items-center text-sm">
                    <span className="font-medium text-gray-700">{e.label}</span>
                    <div className="flex items-center gap-2">
                      <div className="w-32 h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full bg-gray-700" style={{ width: `${e.avg}%` }} />
                      </div>
                      <span className="font-bold w-10 text-right">{e.avg}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-gray-500">Top cuisines</h3>
            <div className="flex flex-wrap gap-2">
              {tasteProfile.cuisines.slice(0, 6).map((c: any, i: number) => (
                <span key={i} className="bg-gray-100 text-gray-700 px-3 py-1 rounded-md text-sm">
                  {c.name} ({c.avg}%, {c.count})
                </span>
              ))}
              {tasteProfile.cuisines.length === 0 && <span className="text-gray-400 text-sm">Not enough data</span>}
            </div>

            <h3 className="text-sm font-semibold text-gray-500 pt-2">Flavor profile</h3>
            {tasteProfile.ingredientsByCategory.length === 0 && (
              <span className="text-xs text-gray-400">N/A</span>
            )}
            {tasteProfile.ingredientsByCategory.map((group: any) => (
              <div key={group.category} className="space-y-1">
                <p className="text-xs font-semibold text-gray-400">{group.label}</p>
                <div className="flex flex-wrap gap-2">
                  {group.entries.map((entry: any) => (
                    <span
                      key={entry.canonical_ingredient_id}
                      className="text-xs px-2 py-1 rounded bg-gray-100 text-gray-700"
                      title={`${entry.sample_size} ratings`}
                    >
                      {entry.canonical_name} ({entry.loved_pct}%{entry.sentiment === 'disliked' || entry.sentiment === 'polarizing' ? `, ${entry.sentiment}` : ''})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Generated Insight */}
      {!insight ? (
        <div className="bg-white p-8 rounded-lg border text-center text-gray-500">
          No AI insight generated yet. Click Generate Insight to start.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-lg border space-y-4">
            <h2 className="text-xl font-semibold">AI Generated Summary</h2>
            <p className="text-gray-800 text-lg">{insight.summary_sentence}</p>
            {insight.health_analysis && (
              <div className="pt-4 border-t">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-medium text-gray-700">Health Analysis</h3>
                  <span className="text-sm font-bold">
                    {insight.health_analysis.score}/100
                  </span>
                </div>
                <p className="text-gray-600 mb-3">{insight.health_analysis.summary}</p>
                {insight.health_analysis.details?.length > 0 && (
                  <ul className="list-disc pl-5 text-sm text-gray-600 space-y-1">
                    {insight.health_analysis.details.map((detail: string, i: number) => (
                      <li key={i}>{detail}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="bg-white p-6 rounded-lg border space-y-6">
            <div>
              <h3 className="font-semibold text-gray-800 mb-3">Recommended Recipes</h3>
              <div className="divide-y">
                {(insight.recommendations || []).map((rec: any, i: number) => (
                  <div key={i} className="py-2">
                    {rec.recipe_id ? (
                      <Link href={`/admin/recipes/${rec.recipe_id}`} className="font-medium text-blue-600 hover:underline">
                        {rec.title}
                      </Link>
                    ) : (
                      <p className="font-medium">{rec.title}</p>
                    )}
                    <p className="text-sm text-gray-500">{rec.description}</p>
                  </div>
                ))}
                {(!insight.recommendations || insight.recommendations.length === 0) && (
                  <span className="text-gray-400 text-sm">Not available</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Parties */}
      <div className="bg-white p-6 rounded-lg border space-y-4">
        <h2 className="text-xl font-semibold">Parties</h2>
        {parties.length === 0 ? (
          <p className="text-sm text-gray-500">Not a member of any party.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {parties.map((p: any) => (
              <Link key={p.id} href={`/admin/parties/${p.id}`} className="block">
                <div className="py-2 rounded-md hover:underline">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-gray-400 mt-1" suppressHydrationWarning>
                    Joined {new Date(p.joinedAt).toLocaleDateString()}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Favorites */}
      {favorites.length > 0 && (
        <div className="bg-white p-6 rounded-lg border space-y-4">
          <h2 className="text-xl font-semibold">Favorited Recipes</h2>
          <div className="flex flex-wrap gap-2">
            {favorites.map((f: any) => (
              <Link key={f.id} href={`/admin/recipes/${f.id}`} className="bg-gray-100 px-3 py-1 rounded-md text-sm hover:bg-gray-200">
                {f.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">Generation Logs</h2>
        <GenerationLogsClient logs={user.logs || []} />
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-xs text-gray-500 font-semibold">{label}</p>
      <p className="text-2xl font-bold text-gray-800">{value}</p>
    </div>
  )
}

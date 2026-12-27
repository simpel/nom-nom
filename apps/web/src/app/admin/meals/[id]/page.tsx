import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import { asRow, generationLogs, isoDate, personName } from '@/server/admin/rows'
import Link from 'next/link'
import GenerationLogsClient from '@/components/admin/GenerationLogsClient'

export default async function MealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()

  const { id } = await params;

  const row = await prisma.meal.findUnique({
    where: { id },
    include: {
      recipe: { select: { id: true, name: true, cuisine: true } },
      ratings: {
        select: {
          reaction: true,
          rater: { select: { firstName: true, lastName: true, displayName: true } },
          eater: { select: { name: true } },
        },
      },
    },
  }).catch(() => null)

  if (!row) {
    return <div className="p-8">Meal not found</div>
  }

  const meal = { ...asRow(row), eaten_on: isoDate(row.eatenOn), recipes: row.recipe }
  const ratingsWithNames = row.ratings.map(r => ({
    reaction: r.reaction,
    name: (r.rater ? personName(r.rater) : r.eater?.name) || 'Unknown',
  }))

  const logs = await generationLogs(id)

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex justify-between items-center bg-white p-6 rounded-lg shadow-sm border">
        <div>
          <h1 className="text-3xl font-bold">Meal: {meal.recipes?.name}</h1>
          <p className="text-gray-500 mt-1">
            Eaten on: {meal.eaten_on} | Recipe: <Link href={`/admin/recipes/${meal.recipes?.id}`} className="text-blue-600 hover:underline">{meal.recipes?.name}</Link>
          </p>
        </div>
        <Link href="/admin">
          <button className="px-4 py-2 border rounded-md hover:bg-gray-50 text-sm font-medium">
            Back to Admin
          </button>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-lg shadow-sm border space-y-4">
          <h2 className="text-xl font-semibold">Notes & Details</h2>
          <p className="text-gray-700 italic">{meal.notes || 'No notes.'}</p>
          <div className="pt-4 border-t text-sm">
            <p><span className="font-medium">Effort:</span> {meal.effort}</p>
            <p><span className="font-medium">Repeat Desire:</span> {meal.repeat_desire}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow-sm border space-y-4">
          <h2 className="text-xl font-semibold">Ratings</h2>
          {ratingsWithNames.length > 0 ? (
            <div className="space-y-2">
              {ratingsWithNames.map((rating: any, i: number) => (
                <div key={i} className="flex justify-between p-2 border-b last:border-0 text-sm">
                  <span>{rating.name}</span>
                  <span className="font-bold">{rating.reaction}/5</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500">No ratings yet.</p>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">Generation Logs</h2>
        <GenerationLogsClient logs={logs || []} />
      </div>
    </div>
  )
}

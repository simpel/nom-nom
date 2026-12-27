import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import RecipesListClient from './RecipesListClient'

export default async function RecipesListPage() {
  await requireAdmin()

  // `embedding` is Unsupported in Prisma: read only whether it is set.
  const [recipes, embedded] = await Promise.all([
    prisma.recipe.findMany({
      select: {
        id: true, name: true, cuisine: true, effort: true, serves: true, healthScore: true, healthVerdict: true,
        recipeKindId: true, cookingMethodId: true, createdAt: true, updatedAt: true,
        _count: { select: { meals: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.$queryRaw<{ id: string }[]>`select id from recipes where embedding is not null`,
  ])
  const hasEmbedding = new Set(embedded.map(r => r.id))

  const combinedData = recipes.map(r => ({
    id: r.id,
    name: r.name,
    cuisine: r.cuisine,
    effort: r.effort,
    serves: r.serves,
    hasEmbedding: hasEmbedding.has(r.id),
    healthScore: r.healthScore,
    healthVerdict: r.healthVerdict,
    hasTaxonomy: r.recipeKindId !== null && r.cookingMethodId !== null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    mealCount: r._count.meals,
  }))

  return (
    <div className="min-h-screen bg-gray-50 p-8 text-black">
      <div className="max-w-7xl mx-auto">
        <header className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">Recipes</h1>
            <p className="text-gray-500">{combinedData.length} recipe{combinedData.length === 1 ? '' : 's'}</p>
          </div>
          <a href="/admin">
            <button className="px-4 py-2 border rounded-md hover:bg-gray-50 text-sm font-medium bg-white">
              Back to Admin
            </button>
          </a>
        </header>

        <RecipesListClient initialData={combinedData} />
      </div>
    </div>
  )
}

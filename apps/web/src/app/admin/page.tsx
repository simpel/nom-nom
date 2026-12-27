import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import AdminDashboardClient from './AdminDashboardClient'

export default async function AdminPage() {
  await requireAdmin()

  const parties = await prisma.party.findMany({
    select: {
      id: true, name: true, isPublic: true, createdAt: true, updatedAt: true,
      insight: { select: { summarySentence: true, updatedAt: true } },
      _count: { select: { meals: true, members: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  const combinedData = parties.map(p => ({
    id: p.id,
    name: p.name,
    is_public: p.isPublic,
    created_at: p.createdAt.toISOString(),
    updated_at: p.updatedAt.toISOString(),
    mealCount: p._count.meals,
    userCount: p._count.members,
    insightSummary: p.insight?.summarySentence ?? undefined,
    insightUpdatedAt: p.insight?.updatedAt.toISOString(),
  }))

  return (
    <div className="min-h-screen bg-gray-50 p-8 text-black">
      <div className="max-w-6xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-bold">Admin Dashboard</h1>
        </header>
        
        <AdminDashboardClient initialData={combinedData} />
      </div>
    </div>
  )
}

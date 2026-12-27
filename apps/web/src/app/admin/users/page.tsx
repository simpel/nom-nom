import { requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@nom-nom/db'
import { isPro, isoDate } from '@/server/admin/rows'
import UsersListClient from './UsersListClient'

export default async function UsersListPage() {
  await requireAdmin()

  const [profiles, mealStats] = await Promise.all([
    prisma.profile.findMany({
      select: {
        id: true, displayName: true, firstName: true, lastName: true, photoPath: true, createdAt: true,
        subscriptionStatus: true, subscriptionExpiresAt: true, onboardingCompletedAt: true,
        user: { select: { email: true } },
        _count: { select: { partyMemberships: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.meal.groupBy({ by: ['createdBy'], _count: { _all: true }, _max: { eatenOn: true } }),
  ])

  const mealStatsByUser = new Map(mealStats.map(m => [m.createdBy, m]))

  const now = Date.now()
  const users = profiles.map(p => {
    const stats = mealStatsByUser.get(p.id)
    return {
      id: p.id,
      name: p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Unnamed',
      email: p.user.email,
      photoPath: p.photoPath,
      createdAt: p.createdAt.toISOString(),
      onboardingCompletedAt: p.onboardingCompletedAt?.toISOString() ?? null,
      subscriptionStatus: p.subscriptionStatus,
      subscriptionExpiresAt: p.subscriptionExpiresAt?.toISOString() ?? null,
      isPro: isPro(p, now),
      mealCount: stats?._count._all ?? 0,
      lastMealDate: stats?._max.eatenOn ? isoDate(stats._max.eatenOn) : null,
      partyCount: p._count.partyMemberships,
    }
  })

  return (
    <div className="min-h-screen bg-gray-50 p-8 text-black">
      <div className="max-w-7xl mx-auto">
        <header className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">Users</h1>
            <p className="text-gray-500">{users.length} user{users.length === 1 ? '' : 's'}</p>
          </div>
          <a href="/admin">
            <button className="px-4 py-2 border rounded-md hover:bg-gray-50 text-sm font-medium bg-white">
              Back to Admin
            </button>
          </a>
        </header>

        <UsersListClient initialData={users} />
      </div>
    </div>
  )
}

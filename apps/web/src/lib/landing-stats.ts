import { prisma } from '@nom-nom/db';

export interface LandingStats {
  meals: number;
  parties: number;
  ratings: number;
}

/**
 * Public counts for the landing page: counts only, never rows. Returns null
 * when the database is unreachable (or at build time without one) so the page
 * can drop the stats instead of showing zeros.
 */
export async function getLandingStats(): Promise<LandingStats | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const [meals, parties, ratings] = await Promise.all([
      prisma.meal.count(),
      prisma.party.count(),
      prisma.mealRating.count(),
    ]);
    return { meals, parties, ratings };
  } catch {
    return null;
  }
}

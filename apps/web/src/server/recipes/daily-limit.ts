import { prisma } from "@nom-nom/db";
import { ApiError } from "@/server/api/errors";

/** Midnight UTC: the server doesn't know the person's time zone. */
export const startOfDay = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Runs `work`, one AI recipe, within the caller's limit: one a day for people
 * an admin limited (/admin/users/:id), no limit for everyone else. The day's
 * recipe is claimed first, so two requests at once can't both pass, and given
 * back when `work` fails.
 */
export async function withDailyRecipeLimit<T>(uid: string, work: () => Promise<T>): Promise<T> {
  const profile = await prisma.profile.findUnique({ where: { id: uid }, select: { aiRecipeLimited: true } });
  if (!profile?.aiRecipeLimited) return work();

  const claimedAt = new Date();
  const { count } = await prisma.profile.updateMany({
    where: { id: uid, OR: [{ aiRecipeUsedAt: null }, { aiRecipeUsedAt: { lt: startOfDay(claimedAt) } }] },
    data: { aiRecipeUsedAt: claimedAt },
  });
  if (!count) throw new ApiError(429, "You can scan one recipe a day. Try again tomorrow, or add this one by hand.", "daily_limit");

  try {
    return await work();
  } catch (error) {
    await prisma.profile
      .updateMany({ where: { id: uid, aiRecipeUsedAt: claimedAt }, data: { aiRecipeUsedAt: null } })
      .catch((e) => console.error("[recipes] could not give back the day's AI recipe", e));
    throw error;
  }
}

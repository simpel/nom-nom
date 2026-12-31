import { prisma } from "@nom-nom/db";
import { ApiError } from "@/server/api/errors";

/** What an admin can limit to one a day for a person, at /admin/users/:id. */
export const DAILY_LIMITS = {
  recipe: {
    limited: "aiRecipeLimited",
    usedAt: "aiRecipeUsedAt",
    message: "You can scan one recipe a day. Try again tomorrow, or add this one by hand.",
  },
  photo: {
    limited: "aiPhotoLimited",
    usedAt: "aiPhotoUsedAt",
    message: "You can generate one photo a day. Try again tomorrow, or add your own.",
  },
} as const;

export type DailyLimitKind = keyof typeof DAILY_LIMITS;

/** Midnight UTC: the server doesn't know the person's time zone. */
export const startOfDay = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Runs `work`, one AI recipe or photo, within the caller's limit: one a day for
 * people an admin limited, no limit for everyone else. The day's one is claimed
 * first, so two requests at once can't both pass, and given back when `work` fails.
 */
export async function withDailyLimit<T>(kind: DailyLimitKind, uid: string, work: () => Promise<T>): Promise<T> {
  const { limited, usedAt, message } = DAILY_LIMITS[kind];
  const profile = await prisma.profile.findUnique({ where: { id: uid } });
  if (!profile?.[limited]) return work();

  const claimedAt = new Date();
  const { count } = await prisma.profile.updateMany({
    where: { id: uid, OR: [{ [usedAt]: null }, { [usedAt]: { lt: startOfDay(claimedAt) } }] },
    data: { [usedAt]: claimedAt },
  });
  if (!count) throw new ApiError(429, message, "daily_limit");

  try {
    return await work();
  } catch (error) {
    await prisma.profile
      .updateMany({ where: { id: uid, [usedAt]: claimedAt }, data: { [usedAt]: null } })
      .catch((e) => console.error(`[ai] could not give back the day's ${kind}`, e));
    throw error;
  }
}

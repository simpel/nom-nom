import { prisma, type Prisma } from "@nom-nom/db";

/** Profile fields only their owner sees (billing ids and state, their AI limits). */
const PRIVATE = {
  revenuecatAppUserId: true, subscriptionStatus: true, subscriptionExpiresAt: true,
  aiRecipeLimited: true, aiRecipeUsedAt: true, aiPhotoLimited: true, aiPhotoUsedAt: true,
} as const;

/** Everyone may read profiles (profiles_select), minus the private fields unless it's you. */
export async function readProfiles(uid: string, ids: Iterable<string>) {
  const wanted = [...new Set(ids)];
  const rows = await prisma.profile.findMany({ where: { id: { in: wanted } } });
  return rows.map((row) => (row.id === uid ? row : omitPrivate(row)));
}

export function omitPrivate<T extends Prisma.ProfileGetPayload<object>>(row: T) {
  const copy: Partial<T> = { ...row };
  for (const key of Object.keys(PRIVATE)) delete copy[key as keyof T];
  return copy;
}

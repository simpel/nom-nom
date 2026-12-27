import { prisma, type GenerationType } from "@nom-nom/db";
import { toJson } from "@/server/api/serialize";

/**
 * Admin pages render rows in the database's snake_case shape (the shape they
 * read from Supabase before), so Prisma results go through `toJson`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const asRow = (value: unknown): any => toJson(value);

/** Generation logs for an entity (party, recipe, meal, profile), newest first. */
export async function generationLogs(entityId: string, type?: GenerationType) {
  const logs = await prisma.generationLog.findMany({
    where: { entityId, ...(type ? { generationType: type } : {}) },
    orderBy: { createdAt: "desc" },
  });
  return asRow(logs) as Record<string, unknown>[];
}

/** First and last name, else the display name. */
export function personName(p: { firstName?: string | null; lastName?: string | null; displayName?: string | null } | null | undefined) {
  if (!p) return null;
  return p.firstName ? `${p.firstName} ${p.lastName ?? ""}`.trim() : p.displayName || null;
}

/** The ISO date (YYYY-MM-DD) of a Postgres `date` column. */
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** The same rule as access.ts `hasPro`: active or canceled, and not expired (no expiry counts). */
export function isPro(p: { subscriptionStatus: string | null; subscriptionExpiresAt: Date | null }, now = Date.now()) {
  return (p.subscriptionStatus === "active" || p.subscriptionStatus === "canceled")
    && (!p.subscriptionExpiresAt || p.subscriptionExpiresAt.getTime() > now);
}

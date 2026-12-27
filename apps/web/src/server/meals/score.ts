import type { Prisma, PrismaClient } from "@nom-nom/db";
import { badRequest } from "@/server/api/errors";

type Db = PrismaClient | Prisma.TransactionClient;

export type RatingAnswers = {
  reaction: number;
  tags: string[];
  plate: number | null;
  again: number | null;
};

/**
 * A rating's score, 0..1 (the old `meal_rating_score` + `meal_ratings_set_score`
 * trigger). The verdict sets the base; wanting it again, how much was eaten and
 * the balance of good vs problem tags move it a little. "Can't eat" (-1) is 0,
 * anything else stays within 0.15..1. Unknown tags are rejected (400).
 */
export async function ratingScore(db: Db, answers: RatingAnswers): Promise<number> {
  const tags = [...new Set(answers.tags)];
  const known = tags.length
    ? await db.ratingTag.findMany({ where: { id: { in: tags } }, select: { id: true, isPositive: true, scored: true } })
    : [];
  if (known.length !== tags.length) {
    const unknown = tags.filter((t) => !known.some((k) => k.id === t));
    throw badRequest(`Unknown rating tag: ${unknown.join(", ")}.`, "unknown_tag");
  }
  const scored = known.filter((t) => t.scored);
  const good = scored.filter((t) => t.isPositive).length;
  const problem = scored.length - good;
  return scoreFor(answers.reaction, answers.plate, answers.again, good, problem);
}

/** The pure formula, given the counts of scored good and problem tags. */
export function scoreFor(reaction: number, plate: number | null, again: number | null, good: number, problem: number): number {
  if (reaction < 0) return 0;
  const base = ({ 5: 1.0, 4: 0.8, 3: 0.6, 2: 0.4 } as Record<number, number>)[reaction] ?? 0.2;
  const againShift = again === 2 ? 0.05 : again === 0 ? -0.05 : 0;
  const plateShift = ({ 3: 0.03, 2: 0.015, 1: -0.015, 0: -0.03 } as Record<number, number>)[plate ?? -1] ?? 0;
  const tagShift = good + problem === 0 ? 0 : (0.02 * (good - problem)) / (good + problem);
  const score = Math.min(1, Math.max(0.15, base + againShift + plateShift + tagShift));
  // The column is numeric(4,3).
  return Math.round(score * 1000) / 1000;
}

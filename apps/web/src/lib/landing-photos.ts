import { prisma } from "@nom-nom/db";
import { signedUrl } from "@/server/api/storage";

export type Verdict = "meh" | "good" | "great" | "amazing";

export interface PileCard {
  src: string;
  alt: string;
  /** Absent when nobody has rated the meal yet: the photo shows without a badge. */
  verdict?: Verdict;
  label?: string;
}

const PILE_SIZE = 7;
/** Signed links outlive the hourly page revalidation by a wide margin. */
const SIGNED_URL_SECONDS = 60 * 60 * 24;

/** Cuisine photos that fill the pile when the database has too few meals. */
const CUISINES: PileCard[] = [
  {
    src: "/landing/swedish.jpg",
    alt: "Swedish dinner",
    verdict: "good",
    label: "Good",
  },
  {
    src: "/landing/mexican.jpg",
    alt: "Mexican dinner",
    verdict: "great",
    label: "Great",
  },
  {
    src: "/landing/thai.jpg",
    alt: "Thai dinner",
    verdict: "great",
    label: "Great",
  },
  {
    src: "/landing/italian.jpg",
    alt: "Italian dinner",
    verdict: "amazing",
    label: "Amazing",
  },
];

/** The four cuisines repeated up to a full pile. */
const FALLBACK: PileCard[] = Array.from(
  { length: PILE_SIZE },
  (_, i) => CUISINES[i % CUISINES.length],
);

const LABELS: Record<Verdict, string> = {
  meh: "Meh",
  good: "Good",
  great: "Great",
  amazing: "Amazing",
};

/**
 * meal_ratings.reaction is the taste scale: -1 Can't eat, 1 Bad, 2 Meh, 3 Good,
 * 4 Great, 5 Amazing. The rounded mean picks the word; the pile only shows
 * dinners worth showing off, so anything below Meh reads as Meh.
 */
function verdictFor(reactions: number[]): Verdict | undefined {
  if (reactions.length === 0) return undefined;
  const mean =
    reactions.reduce((sum, value) => sum + value, 0) / reactions.length;
  const step = Math.round(mean);
  if (step >= 5) return "amazing";
  if (step === 4) return "great";
  if (step === 3) return "good";
  return "meh";
}

/**
 * The newest AI-generated meal photos, each with the verdict the household gave
 * it. Reads generation_logs (so only generated photos qualify, never ones a
 * person took), then the meal's first photo path and its ratings. Falls back to
 * the bundled cuisine photos for any slot it cannot fill.
 */
export async function getLatestMealPhotos(): Promise<PileCard[]> {
  if (!process.env.DATABASE_URL) return FALLBACK;

  try {
    const logs = await prisma.generationLog.findMany({
      where: { generationType: "meal_photo", status: "success" },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { entityId: true },
    });
    const mealIds = [...new Set(logs.map((log) => log.entityId))];
    if (mealIds.length === 0) return FALLBACK;

    const meals = await prisma.meal.findMany({
      where: { id: { in: mealIds } },
      select: { id: true, photoPaths: true, ratings: { select: { reaction: true } } },
    });
    const mealById = new Map(meals.filter((m) => m.photoPaths[0]).map((m) => [m.id, m]));
    const picked = mealIds.filter((id) => mealById.has(id)).slice(0, PILE_SIZE);
    if (picked.length === 0) return FALLBACK;

    // Signed here on the server: the bucket is private.
    const cards = await Promise.all(
      picked.map(async (mealId): Promise<PileCard> => {
        const meal = mealById.get(mealId)!;
        const verdict = verdictFor(meal.ratings.map((r) => r.reaction));
        return {
          src: await signedUrl(meal.photoPaths[0], SIGNED_URL_SECONDS),
          alt: "A recent dinner",
          verdict,
          label: verdict ? LABELS[verdict] : undefined,
        };
      }),
    );

    // Oldest first, so the newest card lands on top of the pile.
    cards.reverse();
    return [...FALLBACK.slice(0, PILE_SIZE - cards.length), ...cards];
  } catch {
    return FALLBACK;
  }
}

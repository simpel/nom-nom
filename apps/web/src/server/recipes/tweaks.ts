import { prisma, type Prisma } from "@nom-nom/db";
import { canSeeMeal, hasPro } from "@/server/api/access";
import { conflict, forbidden, notFound, paymentRequired } from "@/server/api/errors";
import type { Caller } from "@/server/api/handler";
import { chatJson } from "./ai-client";
import { asGroups, clip, flattenIngredients, ingredientLine, parseModelJson } from "./text";

/**
 * Port of suggest-recipe-tweaks: for one party meal, up to three changes
 * that should raise the party's score, from how the party rated the recipe.
 * Pro only. Cached per meal in meal_score_tweaks until a newer rating.
 */

const MAX_TIPS = 3;

const SYSTEM_PROMPT = `You help a home cook make a recipe land better with the people they cook for.
You get the recipe, the meal they just had, and every time this group has eaten it: each person's
score (0 to 100, 50 and above is liked, under 30 is disliked), the tags they picked and any notes.
Suggest at most ${MAX_TIPS} concrete changes to the recipe or how it is served that would most likely
raise the group's score next time. Tie each one to what the ratings say.
- title: a short imperative in plain household language, max 40 characters ("Halve the chilli").
- reason: one sentence, max 80 characters, naming the evidence ("Anna and Leo both said too spicy").
- lift: your estimate of how many points the group's score would rise, an integer from 1 to 40.
Also write:
- headline: what most explains this score, max 30 characters ("Heat sank it").
- summary: one sentence, max 120 characters, saying why.
Sentence case everywhere, never Title Case. No emoji. Never invent ratings that are not in the data. Respond with JSON only:
{"headline":"<text>","summary":"<text>","tips":[{"title":"<text>","reason":"<text>","lift":<int>}]}`;

type Tip = { title: string; reason: string; lift: number };
export type Tweaks = { headline: string; summary: string; tips: Tip[] };

/** The meal's party among the caller's: 404 for a meal they can't see or one with no party, 403 for a non-member. */
async function tweaksParty(uid: string, mealId: string): Promise<string> {
  if (!(await canSeeMeal(uid, mealId))) throw notFound("That meal");
  const links = await prisma.mealParty.findMany({ where: { mealId }, orderBy: { createdAt: "asc" } });
  if (!links.length) throw notFound("A dinner party for this meal");
  const mine = await prisma.partyMember.findFirst({ where: { userId: uid, partyId: { in: links.map((l) => l.partyId) } } });
  if (!mine) throw forbidden("Only members of this dinner party can do that.");
  return mine.partyId;
}

export async function suggestTweaks(user: Caller, mealId: string, force: boolean) {
  const partyId = await tweaksParty(user.id, mealId);
  if (!(await hasPro(user.id))) throw paymentRequired();

  const meal = await prisma.meal.findUniqueOrThrow({ where: { id: mealId }, include: { recipe: true } });
  const servings = await prisma.meal.findMany({
    where: { recipeId: meal.recipeId, parties: { some: { partyId } } },
    include: { ratings: true },
    orderBy: { eatenOn: "desc" },
    take: 12,
  });
  const ratings = servings.flatMap((s) => s.ratings);
  if (!servings.find((s) => s.id === mealId)?.ratings.length) throw conflict("This meal has no ratings yet.", "no_ratings");
  const latest = Math.max(0, ...ratings.map((r) => r.updatedAt.getTime()));

  const cached = await prisma.mealScoreTweak.findUnique({ where: { mealId } });
  // One row per meal: tips for another party (its ratings, names, notes) are not this party's.
  if (!force && cached && cached.partyId === partyId && latest <= cached.generatedAt.getTime()) {
    return { ...(cached.payload as Tweaks), cached: true };
  }

  const raterIds = [...new Set(ratings.flatMap((r) => (r.raterId ? [r.raterId] : [])))];
  const eaterIds = [...new Set(ratings.flatMap((r) => (r.eaterId ? [r.eaterId] : [])))];
  const [profiles, eaters, tags] = await Promise.all([
    prisma.profile.findMany({ where: { id: { in: raterIds } }, select: { id: true, firstName: true, displayName: true } }),
    prisma.eater.findMany({ where: { id: { in: eaterIds } }, select: { id: true, name: true } }),
    prisma.ratingTag.findMany({ select: { id: true, label: true } }),
  ]);
  const names = new Map<string, string>([
    ...profiles.map((p): [string, string] => [p.id, p.firstName || p.displayName || "Member"]),
    ...eaters.map((e): [string, string] => [e.id, e.name]),
  ]);
  const labels = new Map(tags.map((t) => [t.id, t.label]));
  const day = (d: Date) => d.toISOString().slice(0, 10);

  const prompt = JSON.stringify({
    recipe: {
      name: meal.recipe.name,
      cuisine: meal.recipe.cuisine,
      ingredients: flattenIngredients(asGroups(meal.recipe.ingredientGroups)).map(ingredientLine).slice(0, 30),
      instructions: meal.recipe.instructions.slice(0, 20),
    },
    this_meal: { date: day(meal.eatenOn), cook_note: meal.notes || null },
    servings: servings.map((s) => ({
      date: day(s.eatenOn),
      is_this_meal: s.id === mealId,
      cook_note: s.notes || null,
      ratings: s.ratings.map((r) => ({
        who: names.get((r.raterId ?? r.eaterId)!) ?? "Someone",
        score: Math.round(Number(r.score) * 100),
        tags: r.tags.map((t) => labels.get(t) ?? t),
        note: r.note || null,
      })),
    })),
  });

  const parsed = await chatJson({
    feature: "recipe-tweaks",
    system: SYSTEM_PROMPT,
    user: prompt,
    parse: parseModelJson,
    attempts: 3,
    log: { type: "recipe_tweaks", entityId: mealId, targetId: partyId, prompt },
  });
  const tips: Tip[] = [];
  for (const t of Array.isArray(parsed.tips) ? parsed.tips : []) {
    const title = clip(t?.title, 60);
    if (!title) continue;
    tips.push({ title, reason: clip(t?.reason, 120), lift: Math.max(1, Math.min(40, Math.round(Number(t?.lift) || 1))) });
    if (tips.length === MAX_TIPS) break;
  }
  const payload: Tweaks = { headline: clip(parsed.headline, 40), summary: clip(parsed.summary, 160), tips };
  const row = { partyId, payload: payload as unknown as Prisma.InputJsonValue, generatedAt: new Date() };
  await prisma.mealScoreTweak.upsert({ where: { mealId }, create: { mealId, ...row }, update: row });
  return { ...payload, cached: false };
}

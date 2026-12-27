import { prisma } from "@nom-nom/db";
import type { Caller } from "@/server/api/handler";
import { requireMember } from "@/server/parties/party";
import { chatJson } from "./ai-client";
import { asGroups, flattenIngredients, parseModelJson } from "./text";

/**
 * Port of recommend-party-recipes: pgvector narrows the candidates to what
 * the party's ratings point at, then a model picks and explains a few.
 * Cached in party_recommendations for 24 hours or until a newer rating.
 */

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_RATED_RECIPES = 2;
const MAX_PICKS = 8;

const SYSTEM_PROMPT = `You recommend dinner recipes for a group of people who eat together.
You get the group's rating history (scores 0 to 100, 50 and above is liked, under 30 is disliked),
what each member liked and disliked, and a list of candidate recipes.
Pick ${MAX_PICKS} candidates at most that this specific group is most likely to enjoy. Avoid anything
that resembles what a member disliked. Prefer variety over near-duplicates.
For each pick write one short, concrete reason (max 90 characters) tied to the group's tastes.
Use only candidate ids from the list. Respond with JSON only:
{"picks":[{"recipe_id":"<uuid>","reason":"<text>"}]}`;

type Pick = { recipe_id: string; reason: string };
type Candidate = { id: string; name: string; cuisine: string | null; ingredient_groups: unknown; health_score: number | null; effort: number | null };

/** party_recommendation_candidates: near the liked recipes' mean embedding, a quarter away from the disliked. */
export function candidates(partyId: string, uid: string, limit = 30) {
  return prisma.$queryRaw<Candidate[]>`
    with party_meals as (
      select m.id as meal_id, m.recipe_id from meal_parties mp join meals m on m.id = mp.meal_id
      where mp.party_id = ${partyId}::uuid
    ),
    meal_avg as (
      select pm.recipe_id, avg(mr.score) as score from party_meals pm
      join meal_ratings mr on mr.meal_id = pm.meal_id group by pm.recipe_id, pm.meal_id
    ),
    liked as (select avg(d.embedding) as v from meal_avg ma join recipes d on d.id = ma.recipe_id
              where ma.score >= 0.5 and d.embedding is not null),
    disliked as (select avg(d.embedding) as v from meal_avg ma join recipes d on d.id = ma.recipe_id
                 where ma.score < 0.3 and d.embedding is not null)
    select d.id, d.name, d.cuisine, d.ingredient_groups, d.health_score, d.effort::int as effort
    from recipes d cross join liked l left join disliked x on true
    where l.v is not null and d.embedding is not null and d.is_deleted = false
      -- Picks are cached and shown to every member, so only recipes they can all read.
      and d.is_public = true
      and d.id not in (select recipe_id from party_meals)
    order by (d.embedding <=> l.v) - 0.25 * coalesce(d.embedding <=> x.v, 0)
    limit ${limit}`;
}

export async function recommendForParty(user: Caller, partyId: string, force: boolean) {
  await requireMember(user, partyId);
  const meals = await prisma.meal.findMany({
    where: { parties: { some: { partyId } } },
    select: { recipeId: true, recipe: { select: { name: true } }, ratings: { select: { score: true, raterId: true, eaterId: true, updatedAt: true } } },
  });
  const latest = Math.max(0, ...meals.flatMap((m) => m.ratings.map((r) => r.updatedAt.getTime())));

  const cached = await prisma.partyRecommendation.findMany({ where: { partyId }, orderBy: { rank: "asc" } });
  if (!force && cached.length) {
    const generatedAt = Math.max(...cached.map((c) => c.generatedAt.getTime()));
    if (Date.now() - generatedAt < CACHE_TTL_MS && latest <= generatedAt) {
      return { recommendations: cached.map((c) => ({ recipe_id: c.recipeId, reason: c.reason })), cached: true };
    }
  }

  const clear = () => prisma.partyRecommendation.deleteMany({ where: { partyId } });
  const rated = new Map<string, { name: string; scores: number[] }>();
  for (const m of meals) for (const r of m.ratings) {
    const entry = rated.get(m.recipeId) ?? { name: m.recipe.name, scores: [] };
    entry.scores.push(Number(r.score) * 100);
    rated.set(m.recipeId, entry);
  }
  if (rated.size < MIN_RATED_RECIPES) {
    await clear();
    return { recommendations: [], cached: false, reason: "not-enough-history" };
  }
  const pool = await candidates(partyId, user.id);
  if (!pool.length) {
    await clear();
    return { recommendations: [], cached: false, reason: "no-candidates" };
  }

  const ids = (key: "raterId" | "eaterId") => [...new Set(meals.flatMap((m) => m.ratings.flatMap((r) => (r[key] ? [r[key]!] : []))))];
  const [profiles, eaters] = await Promise.all([
    prisma.profile.findMany({ where: { id: { in: ids("raterId") } }, select: { id: true, displayName: true } }),
    prisma.eater.findMany({ where: { id: { in: ids("eaterId") } }, select: { id: true, name: true } }),
  ]);
  const names = new Map<string, string>([
    ...profiles.map((p): [string, string] => [p.id, p.displayName || "Member"]),
    ...eaters.map((e): [string, string] => [e.id, e.name]),
  ]);
  const members = new Map<string, { liked: Set<string>; disliked: Set<string> }>();
  for (const m of meals) for (const r of m.ratings) {
    const who = names.get((r.raterId ?? r.eaterId)!) ?? "Someone";
    const entry = members.get(who) ?? { liked: new Set(), disliked: new Set() };
    if (Number(r.score) >= 0.5) entry.liked.add(m.recipe.name);
    if (Number(r.score) < 0.3) entry.disliked.add(m.recipe.name);
    members.set(who, entry);
  }
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  const prompt = JSON.stringify({
    party_history: [...rated.values()].map((d) => ({ name: d.name, avg: Math.round(avg(d.scores)) }))
      .sort((a, b) => b.avg - a.avg).slice(0, 20),
    members: [...members].map(([name, v]) => ({ name, liked: [...v.liked].slice(0, 8), disliked: [...v.disliked].slice(0, 8) })),
    candidates: pool.map((c) => ({
      recipe_id: c.id, name: c.name, cuisine: c.cuisine, effort: c.effort, health_score: c.health_score,
      ingredients: flattenIngredients(asGroups(c.ingredient_groups)).map((i) => i.ingredient).filter(Boolean).slice(0, 12),
    })),
  });
  const parsed = await chatJson({
    feature: "party-recommendations",
    system: SYSTEM_PROMPT,
    user: prompt,
    parse: parseModelJson,
    log: { type: "party_recommendation", entityId: partyId, prompt },
  });

  // Only real candidates, once each, in the model's order.
  const allowed = new Set(pool.map((c) => c.id));
  const picks: Pick[] = [];
  for (const p of Array.isArray(parsed?.picks) ? parsed.picks : []) {
    if (!allowed.has(p?.recipe_id) || picks.some((x) => x.recipe_id === p.recipe_id)) continue;
    picks.push({ recipe_id: p.recipe_id, reason: String(p.reason ?? "").slice(0, 140) });
    if (picks.length === MAX_PICKS) break;
  }
  if (!picks.length) return { recommendations: [], cached: false, reason: "no-valid-picks" };

  await prisma.$transaction([
    prisma.partyRecommendation.deleteMany({ where: { partyId } }),
    prisma.partyRecommendation.createMany({
      data: picks.map((p, rank) => ({ partyId, recipeId: p.recipe_id, rank, reason: p.reason })),
    }),
  ]);
  return { recommendations: picks, cached: false };
}

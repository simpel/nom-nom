import { prisma } from "@nom-nom/db";

export type RecipeSuggestion = {
  id: string;
  name: string;
  cuisine: string | null;
  health_score: number | null;
  effort: number | null;
  similarity: number;
};

/**
 * Public recipes the party has not eaten, closest to the party's taste: the
 * mean embedding of recipes its members (or their eaters) rated 3 or more.
 * Port of the old `suggest_recipes_for_party` RPC.
 */
export async function suggestRecipesForParty(partyId: string, count = 5): Promise<RecipeSuggestion[]> {
  return prisma.$queryRaw<RecipeSuggestion[]>`
    with party_taste as (
      select avg(r.embedding) as taste
      from meal_parties mp
      join meals m on m.id = mp.meal_id
      join recipes r on r.id = m.recipe_id
      join meal_ratings mr on mr.meal_id = m.id
      join party_members pm on pm.party_id = mp.party_id
        and pm.user_id = coalesce(mr.rater_id, (select owner_id from eaters where id = mr.eater_id))
      where mp.party_id = ${partyId}::uuid and r.embedding is not null and mr.reaction >= 3
    ),
    eaten as (
      select distinct m.recipe_id from meal_parties mp join meals m on m.id = mp.meal_id
      where mp.party_id = ${partyId}::uuid
    )
    select r.id, r.name, r.cuisine, r.health_score, r.effort::int as effort,
           (1 - (r.embedding <=> pt.taste))::float8 as similarity
    from recipes r cross join party_taste pt
    where pt.taste is not null and r.embedding is not null
      and r.is_public and not r.is_deleted
      and r.id not in (select recipe_id from eaten)
    order by r.embedding <=> pt.taste
    limit ${count}`;
}

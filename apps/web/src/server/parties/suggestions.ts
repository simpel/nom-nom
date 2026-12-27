import { prisma } from "@nom-nom/db";

export type PartySuggestion = {
  partyId: string;
  similarPartyId: string | null;
  similarity: number | null;
  sharedCuisine: string | null;
};

/**
 * suggest_parties(): public parties you're not in and don't follow, closest
 * first to one of your own parties by the average embedding of the recipes
 * they've eaten. Parties that can't be scored come last, newest first.
 */
export async function suggestParties(uid: string, limit: number, offset: number): Promise<PartySuggestion[]> {
  const rows = await prisma.$queryRaw<
    { party_id: string; similar_party_id: string | null; similarity: number | null; shared_cuisine: string | null }[]
  >`
    with my_parties as (
        select pm.party_id as id from party_members pm where pm.user_id = ${uid}::uuid
    ),
    followed as (
        select pf.party_id as id from party_followers pf where pf.user_id = ${uid}::uuid
    ),
    centroids as materialized (
        select mp.party_id, avg(d.embedding) as v
        from meal_parties mp
        join meals m on m.id = mp.meal_id
        join recipes d on d.id = m.recipe_id
        where d.embedding is not null
        group by mp.party_id
    ),
    scored as (
        select p.id as party_id, p.created_at, best.similar_party_id, best.similarity
        from parties p
        left join centroids c on c.party_id = p.id
        left join lateral (
            select mine.party_id as similar_party_id, 1 - (c.v <=> mine.v) as similarity
            from centroids mine
            where mine.party_id in (select id from my_parties)
            order by c.v <=> mine.v
            limit 1
        ) best on c.party_id is not null
        where p.is_public = true
          and p.id not in (select id from my_parties)
          and p.id not in (select id from followed)
    )
    select s.party_id::text,
           s.similar_party_id::text,
           s.similarity::float8 as similarity,
           (
               select d.cuisine
               from meal_parties mp
               join meals m on m.id = mp.meal_id
               join recipes d on d.id = m.recipe_id
               where mp.party_id = s.party_id
                 and s.similar_party_id is not null
                 and d.cuisine is not null
                 and d.cuisine in (
                     select d2.cuisine
                     from meal_parties mp2
                     join meals m2 on m2.id = mp2.meal_id
                     join recipes d2 on d2.id = m2.recipe_id
                     where mp2.party_id = s.similar_party_id and d2.cuisine is not null
                 )
               group by d.cuisine
               order by count(*) desc, d.cuisine
               limit 1
           ) as shared_cuisine
    from scored s
    order by s.similarity desc nulls last, s.created_at desc, s.party_id
    limit ${limit}
    offset ${offset}
  `;
  return rows.map((r) => ({
    partyId: r.party_id,
    similarPartyId: r.similar_party_id,
    similarity: r.similarity === null ? null : Number(r.similarity),
    sharedCuisine: r.shared_cuisine,
  }));
}

import { prisma } from "@nom-nom/db";

export type FlavorEntry = {
  canonical_ingredient_id: string;
  canonical_name: string;
  category: string;
  sample_size: number;
  loved_pct: number;
  polarization: number;
  sentiment: "insufficient" | "polarizing" | "loved" | "disliked" | "mixed";
};

/**
 * How a person (`scope: "person"`, a profile or eater id) or a party (its
 * members' and their eaters' ratings) likes each canonical ingredient: per
 * recipe, the mean verdict on a 0..1 scale; per ingredient, the mean and
 * spread over the recipes using it. Ingredients seen in fewer than two recipes
 * are left out. Port of the old `get_flavor_profile` RPC.
 */
export async function flavorProfile(scope: "person" | "party", id: string): Promise<FlavorEntry[]> {
  return prisma.$queryRaw<FlavorEntry[]>`
    with verdicts as (
      select m.recipe_id, mr.meal_id, mr.rater_id, mr.eater_id,
             case mr.reaction when -1 then 0.0 when 1 then 0.2 when 2 then 0.4
                              when 3 then 0.6 when 4 then 0.8 when 5 then 1.0 else 0.6 end as score
      from meal_ratings mr
      join meals m on m.id = mr.meal_id
    ),
    target_scores as (
      select v.recipe_id, avg(v.score) as score
      from verdicts v
      join meal_parties mp on mp.meal_id = v.meal_id
      join party_members pm on pm.party_id = mp.party_id
        and pm.user_id = coalesce(v.rater_id, (select owner_id from eaters where id = v.eater_id))
      where ${scope} = 'party' and mp.party_id = ${id}::uuid
      group by v.recipe_id
      union all
      select v.recipe_id, avg(v.score)
      from verdicts v
      where ${scope} = 'person' and coalesce(v.rater_id, v.eater_id) = ${id}::uuid
      group by v.recipe_id
    ),
    ingredient_scores as (
      select ric.canonical_ingredient_id, ts.score
      from recipe_ingredients_canonical ric
      join target_scores ts on ts.recipe_id = ric.recipe_id
    )
    select iv.id as canonical_ingredient_id, iv.canonical_name, iv.category,
           count(*)::int as sample_size,
           round((avg(s.score) * 100)::numeric)::int as loved_pct,
           round((coalesce(stddev_pop(s.score), 0) * 100)::numeric)::int as polarization,
           case
             when count(*) < 2 then 'insufficient'
             when coalesce(stddev_pop(s.score), 0) > 0.25 then 'polarizing'
             when avg(s.score) >= 0.7 then 'loved'
             when avg(s.score) <= 0.35 then 'disliked'
             else 'mixed'
           end as sentiment
    from ingredient_scores s
    join ingredient_vocabulary iv on iv.id = s.canonical_ingredient_id
    group by iv.id, iv.canonical_name, iv.category
    having count(*) >= 2
    order by loved_pct desc`;
}

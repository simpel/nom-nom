import { prisma } from '@nom-nom/db'

// The rating model as the admin sees it: taxonomy terms carry traits, traits decide
// which "what stood out" tags a meal offers, and each tag names the verdicts that offer
// it. Stored in taxonomy_terms.rating_traits and rating_tags.

export const TRAITS = [
  { id: 'crust', label: 'Crust', description: 'A crust, crisp coating or crisp edges' },
  { id: 'saucy', label: 'Saucy', description: 'Built around a sauce, broth or liquid' },
  { id: 'raw', label: 'Raw', description: 'Mostly raw or cured, not cooked' },
  { id: 'meat_fish', label: 'Meat & fish', description: 'Centred on a piece of meat or fish' },
  { id: 'starch', label: 'Starch', description: 'Centred on pasta, rice, noodles or dough' },
  { id: 'smoky', label: 'Smoky', description: 'Smoked or chargrilled flavour' },
] as const

// Not stored on terms: how a tag with no trait, or the cooked trait, reaches a recipe.
export const ANY_TRAIT = { id: 'any', label: 'Any recipe', description: 'Tags with no trait: offered on every recipe' }
export const COOKED_TRAIT = { id: 'cooked', label: 'Any cooked recipe', description: 'Every recipe whose terms do not carry raw' }

export const VERDICTS = [
  { value: 5, label: 'Amazing', score: 100 },
  { value: 4, label: 'Great', score: 80 },
  { value: 3, label: 'Good', score: 60 },
  { value: 2, label: 'Meh', score: 40 },
  { value: 1, label: 'Bad', score: 20 },
  { value: -1, label: "Can't eat", score: 0 },
] as const

export const TRAIT_DIMENSIONS = ['recipe_kind', 'cooking_method'] as const

export const DIMENSION_LABELS: Record<string, string> = {
  recipe_kind: 'Recipe kind',
  cooking_method: 'Cooking method',
  cuisine: 'Cuisine',
}

export type Term = {
  id: string
  dimension: string
  slug: string
  name: string
  aliases: string[]
  rating_traits: string[]
  created_at: string
}

export type RatingTag = {
  id: string
  label: string
  is_positive: boolean
  scored: boolean
  verdicts: number[]
  trait: string | null
  tag_group: string
  sort: number
}

export type RatingModel = {
  terms: Term[]
  tags: RatingTag[]
  /** term id → recipes using it as recipe kind, cooking method or cuisine */
  recipeCounts: Map<string, number>
  /** tag id → ratings that chose it */
  tagUsage: Map<string, number>
}

export async function loadRatingModel(): Promise<RatingModel> {
  const [terms, tags, recipes, ratings] = await Promise.all([
    prisma.taxonomyTerm.findMany({
      select: { id: true, dimension: true, slug: true, name: true, aliases: true, ratingTraits: true, createdAt: true },
      orderBy: [{ dimension: 'asc' }, { name: 'asc' }],
    }),
    prisma.ratingTag.findMany({ orderBy: { sort: 'asc' } }),
    prisma.recipe.findMany({ select: { recipeKindId: true, cookingMethodId: true, cuisineId: true } }),
    prisma.mealRating.findMany({ select: { tags: true } }),
  ])

  const recipeCounts = new Map<string, number>()
  for (const d of recipes) {
    for (const id of [d.recipeKindId, d.cookingMethodId, d.cuisineId]) {
      if (id) recipeCounts.set(id, (recipeCounts.get(id) ?? 0) + 1)
    }
  }
  const tagUsage = new Map<string, number>()
  for (const r of ratings) {
    for (const t of r.tags) tagUsage.set(t, (tagUsage.get(t) ?? 0) + 1)
  }

  return {
    terms: terms.map(t => ({
      id: t.id, dimension: t.dimension, slug: t.slug, name: t.name, aliases: t.aliases,
      rating_traits: t.ratingTraits, created_at: t.createdAt.toISOString(),
    })),
    tags: tags.map(t => ({
      id: t.id, label: t.label, is_positive: t.isPositive, scored: t.scored, verdicts: t.verdicts,
      trait: t.trait, tag_group: t.tagGroup, sort: t.sort,
    })),
    recipeCounts,
    tagUsage,
  }
}

export async function loadTermRecipes(termId: string) {
  return prisma.recipe.findMany({
    where: { OR: [{ recipeKindId: termId }, { cookingMethodId: termId }, { cuisineId: termId }] },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  })
}

/** The trait node a tag hangs off: its trait, or Any recipe when it has none. */
export function tagTraitId(tag: RatingTag) {
  return tag.trait ?? ANY_TRAIT.id
}

export function traitInfo(id: string) {
  if (id === ANY_TRAIT.id) return ANY_TRAIT
  if (id === COOKED_TRAIT.id) return COOKED_TRAIT
  return TRAITS.find(t => t.id === id) ?? null
}

/** Does a recipe with these traits offer this tag (for some verdict)? Mirrors the app. */
export function tagFitsTraits(tag: RatingTag, traits: string[]) {
  if (tag.trait === null) return true
  if (tag.trait === COOKED_TRAIT.id) return !traits.includes('raw')
  return traits.includes(tag.trait)
}

/** Trait-carrying terms (recipe kinds, cooking methods). */
export function traitTerms(terms: Term[]) {
  return terms.filter(t => (TRAIT_DIMENSIONS as readonly string[]).includes(t.dimension))
}

/** Terms whose traits make this tag fit (only the ones that name the trait). */
export function termsOfferingTag(tag: RatingTag, terms: Term[]) {
  if (tag.trait === null || tag.trait === COOKED_TRAIT.id) return []
  return traitTerms(terms).filter(t => t.rating_traits.includes(tag.trait!))
}

export function verdictLabel(value: number) {
  return VERDICTS.find(v => v.value === value)?.label ?? String(value)
}

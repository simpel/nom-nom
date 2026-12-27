import { prisma, type Prisma } from "@nom-nom/db";

/**
 * Who may see and change what: the Supabase row-level security, ported.
 *
 * Each rule is a Prisma `where` built for one user, so the same rule filters
 * a list (`findMany({ where: visibleMeals(uid) })`) and checks one row
 * (`can(prisma.meal, id, visibleMeals(uid))`). The SQL each one replaces is
 * named so the two can be compared; the old policies are in
 * apps/supabase/migrations until the cutover.
 */

// is_party_member(party_id)
export const memberOf = (uid: string): Prisma.PartyWhereInput => ({ members: { some: { userId: uid } } });

// parties_select: a member, a public party, or one with a pending invite for you.
export const visibleParties = (uid: string, email: string): Prisma.PartyWhereInput => ({
  OR: [
    memberOf(uid),
    { isPublic: true },
    { invites: { some: { status: "pending", OR: [{ inviteeId: uid }, { inviteeEmail: email }] } } },
  ],
});

// is_meal_participant(meal_id): the cook, an invitee, a member of a party it
// was shared to, or anyone when it was shared to a public party.
export const visibleMeals = (uid: string): Prisma.MealWhereInput => ({
  OR: [
    { createdBy: uid },
    { invites: { some: { inviteeId: uid } } },
    { parties: { some: { party: memberOf(uid) } } },
    { parties: { some: { party: { isPublic: true } } } },
  ],
});

// can_rate_meal(meal_id): a participant, but a public party isn't enough.
export const rateableMeals = (uid: string): Prisma.MealWhereInput => ({
  OR: [
    { createdBy: uid },
    { invites: { some: { inviteeId: uid } } },
    { parties: { some: { party: memberOf(uid) } } },
  ],
});

// shares_meal_party(meal_id)
export const mealsInMyParties = (uid: string): Prisma.MealWhereInput => ({
  parties: { some: { party: memberOf(uid) } },
});

// recipes_select / can_read_recipe(recipe_id): yours, a live public one, or
// one behind a meal you cooked, were invited to, or that was shared to your party.
export const readableRecipes = (uid: string): Prisma.RecipeWhereInput => ({
  OR: [
    { ownerId: uid },
    { isDeleted: false, isPublic: true },
    { meals: { some: { createdBy: uid } } },
    { meals: { some: { invites: { some: { inviteeId: uid } } } } },
    { meals: { some: { parties: { some: { party: memberOf(uid) } } } } },
  ],
});

// eaters_select: yours, or the eaters of someone who invited you to a meal.
export const visibleEaters = (uid: string): Prisma.EaterWhereInput => ({
  OR: [
    { ownerId: uid },
    { owner: { meals: { some: { invites: { some: { inviteeId: uid } } } } } },
  ],
});

export async function isPartyMember(uid: string, partyId: string): Promise<boolean> {
  return (await prisma.partyMember.count({ where: { partyId, userId: uid } })) > 0;
}

export async function canSeeMeal(uid: string, mealId: string): Promise<boolean> {
  return (await prisma.meal.count({ where: { id: mealId, ...visibleMeals(uid) } })) > 0;
}

export async function canRateMeal(uid: string, mealId: string): Promise<boolean> {
  return (await prisma.meal.count({ where: { id: mealId, ...rateableMeals(uid) } })) > 0;
}

export async function canReadRecipe(uid: string, recipeId: string): Promise<boolean> {
  return (await prisma.recipe.count({ where: { id: recipeId, ...readableRecipes(uid) } })) > 0;
}

// has_pro(user_id)
export async function hasPro(uid: string): Promise<boolean> {
  const count = await prisma.profile.count({
    where: {
      id: uid,
      subscriptionStatus: { in: ["active", "canceled"] },
      OR: [{ subscriptionExpiresAt: null }, { subscriptionExpiresAt: { gt: new Date() } }],
    },
  });
  return count > 0;
}

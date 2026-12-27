import { hideEmailMatches } from "@/server/api/invite-privacy";
import { prisma, route } from "@/server/api/handler";
import { memberOf, readableRecipes, visibleEaters, visibleMeals, visibleParties } from "@/server/api/access";
import { readProfiles } from "@/server/api/profiles";

/**
 * Everything the app loads at start (FoodStore.load), each list filtered by
 * the same rule its Supabase table had, plus the profiles they mention.
 */
export const GET = route(async ({ user }) => {
  const uid = user.id;
  const publicParty = { party: { isPublic: true } };
  const [
    recipes, meals, eaters, ratings, invites, notifications, parties, partyMembers,
    partyInvites, partyFollowers, mealParties, recipeFavorites, categories, taxonomyTerms, ratingTags,
  ] = await Promise.all([
    prisma.recipe.findMany({ where: readableRecipes(uid) }),
    prisma.meal.findMany({ where: visibleMeals(uid) }),
    prisma.eater.findMany({ where: visibleEaters(uid) }),
    prisma.mealRating.findMany({ where: { meal: visibleMeals(uid) } }),
    prisma.mealInvite.findMany({ where: { OR: [{ inviterId: uid }, { inviteeId: uid }] } }).then((r) => hideEmailMatches(r, uid)),
    prisma.notification.findMany({ where: { userId: uid }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.party.findMany({ where: visibleParties(uid, user.email) }),
    prisma.partyMember.findMany({ where: { OR: [{ userId: uid }, { party: memberOf(uid) }, publicParty] } }),
    prisma.partyInvite
      .findMany({ where: { OR: [{ inviterId: uid }, { inviteeId: uid }, { party: memberOf(uid) }] } })
      .then((r) => hideEmailMatches(r, uid)),
    prisma.partyFollower.findMany({ where: { OR: [{ userId: uid }, { party: memberOf(uid) }, publicParty] } }),
    prisma.mealParty.findMany({ where: { OR: [{ party: memberOf(uid) }, { meal: { createdBy: uid } }, publicParty] } }),
    prisma.recipeFavorite.findMany({ where: { userId: uid } }),
    prisma.category.findMany(),
    prisma.taxonomyTerm.findMany(),
    prisma.ratingTag.findMany({ orderBy: { sort: "asc" } }),
  ]);

  const people = new Set<string>([uid]);
  const add = (id: string | null | undefined) => id && people.add(id);
  meals.forEach((m) => add(m.createdBy));
  recipes.forEach((r) => add(r.ownerId));
  invites.forEach((i) => (add(i.inviterId), add(i.inviteeId)));
  ratings.forEach((r) => add(r.raterId));
  partyMembers.forEach((m) => add(m.userId));
  partyInvites.forEach((i) => (add(i.inviterId), add(i.inviteeId)));
  parties.forEach((p) => add(p.createdBy));
  partyFollowers.forEach((f) => add(f.userId));

  return {
    recipes, meals, eaters, ratings, invites, notifications, parties,
    partyMembers, partyInvites, partyFollowers, mealParties, recipeFavorites,
    categories, taxonomyTerms, ratingTags,
    profiles: await readProfiles(uid, people),
  };
});

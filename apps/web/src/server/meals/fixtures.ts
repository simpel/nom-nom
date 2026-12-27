import { prisma } from "@nom-nom/db";
import { unique, type TestUser } from "@/server/test/helpers";

/** Test rows for the meals module. Only for *.test.ts files. */

export async function recipeOf(owner: TestUser, isPublic = false) {
  return prisma.recipe.create({ data: { ownerId: owner.id, name: "Tacos", normalizedName: unique("tacos"), isPublic } });
}

export async function mealOf(cook: TestUser) {
  const recipe = await recipeOf(cook);
  return prisma.meal.create({ data: { recipeId: recipe.id, createdBy: cook.id } });
}

export async function partyWith(members: TestUser[], isPublic = false) {
  return prisma.party.create({
    data: {
      name: unique("Party"),
      inviteCode: unique("c").slice(0, 10),
      isPublic,
      createdBy: members[0]?.id,
      members: { create: members.map((m) => ({ userId: m.id })) },
    },
  });
}

export async function serve(mealId: string, partyId: string) {
  return prisma.mealParty.create({ data: { mealId, partyId } });
}

export const notesOf = (userId: string, mealId: string) =>
  prisma.notification.findMany({ where: { userId, mealId }, orderBy: { createdAt: "asc" } });

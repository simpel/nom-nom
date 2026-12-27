import type { PrismaClient } from "../generated/prisma/client";

/**
 * What happens to the rest of the data when an account is created or deleted.
 * Better Auth's database hooks call these (apps/web/src/lib/auth.ts); they
 * replace Supabase's handle_new_user and handle_user_deletion triggers.
 */

type NewUser = { id: string; email: string; name?: string | null };

/** "Ada Lovelace" → { first: "Ada", last: "Lovelace" }. */
function splitName(name: string): { first: string; last: string } {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}

/**
 * Creates the user's profile and claims the meal and party invites that were
 * sent to their email before they had an account.
 */
export async function setUpNewAccount(prisma: PrismaClient, user: NewUser): Promise<void> {
  const email = user.email.trim().toLowerCase();
  const name = user.name?.trim() ?? "";
  const { first, last } = splitName(name);

  await prisma.$transaction([
    prisma.profile.upsert({
      where: { id: user.id },
      create: {
        id: user.id,
        firstName: first,
        lastName: last,
        displayName: name || email.split("@")[0] || "",
      },
      update: {},
    }),
    prisma.mealInvite.updateMany({
      where: { inviteeId: null, inviteeEmail: email },
      data: { inviteeId: user.id },
    }),
    prisma.partyInvite.updateMany({
      where: { inviteeId: null, inviteeEmail: email },
      data: { inviteeId: user.id },
    }),
  ]);
}

/**
 * Runs before a user row is deleted. Each party the user created goes to its
 * longest-standing other member, or is deleted when nobody else is in it.
 * Everything else follows from the foreign keys: private rows cascade, shared
 * ones (recipes, meals, ratings, invites) keep their data with the user's id
 * set to null.
 */
export async function prepareUserDeletion(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const parties = await tx.party.findMany({
      where: { createdById: userId },
      select: {
        id: true,
        members: {
          where: { userId: { not: userId } },
          orderBy: { joinedAt: "asc" },
          take: 1,
          select: { userId: true },
        },
      },
    });

    for (const party of parties) {
      const heir = party.members[0]?.userId;
      if (heir) {
        await tx.party.update({ where: { id: party.id }, data: { createdById: heir } });
      } else {
        await tx.party.delete({ where: { id: party.id } });
      }
    }
  });
}

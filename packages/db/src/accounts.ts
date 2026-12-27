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
 * sent to their email before they had an account. Each claimed invite gets
 * the inbox notification it would have had for an existing user (the old
 * notify_invitee / notify_party_invitee triggers fired on the claim too).
 * Returns the new notification ids so the caller can queue their pushes.
 */
export async function setUpNewAccount(prisma: PrismaClient, user: NewUser): Promise<string[]> {
  const email = user.email.trim().toLowerCase();
  const name = user.name?.trim() ?? "";
  const { first, last } = splitName(name);

  return prisma.$transaction(async (tx) => {
    await tx.profile.upsert({
      where: { id: user.id },
      create: {
        id: user.id,
        firstName: first,
        lastName: last,
        displayName: name || email.split("@")[0] || "",
      },
      update: {},
    });

    const unclaimed = { inviteeId: null, inviteeEmail: email };
    const mealInvites = await tx.mealInvite.findMany({
      where: unclaimed,
      select: { mealId: true, inviterId: true, meal: { select: { recipe: { select: { name: true } } } } },
    });
    const partyInvites = await tx.partyInvite.findMany({
      where: { ...unclaimed, status: "pending" },
      select: { partyId: true, inviterId: true, party: { select: { name: true } } },
    });
    await tx.mealInvite.updateMany({ where: unclaimed, data: { inviteeId: user.id } });
    await tx.partyInvite.updateMany({ where: unclaimed, data: { inviteeId: user.id } });

    const inviterNames = new Map(
      (
        await tx.profile.findMany({
          where: { id: { in: partyInvites.flatMap((i) => (i.inviterId ? [i.inviterId] : [])) } },
          select: { id: true, displayName: true },
        })
      ).map((p) => [p.id, p.displayName.trim()]),
    );

    const notes = [
      ...mealInvites.map((i) => ({
        userId: user.id,
        mealId: i.mealId,
        kind: "rating_request" as const,
        title: "How was it?",
        body: `${i.meal.recipe?.name ?? "A meal"} is waiting for your rating.`,
      })),
      ...[...new Map(partyInvites.map((i) => [i.partyId, i])).values()].map((i) => ({
        userId: user.id,
        partyId: i.partyId,
        kind: "party_invite" as const,
        title: "Dinner Party Invitation",
        body: `${(i.inviterId && inviterNames.get(i.inviterId)) || "Someone"} invited you to join ${i.party.name || "a dinner party"}.`,
      })),
    ];
    const created = await tx.notification.createManyAndReturn({ data: notes, select: { id: true } });
    return created.map((n) => n.id);
  });
}

/**
 * Runs before a user row is deleted. Each party the user created goes to its
 * longest-standing other member, or is deleted when nobody else is in it,
 * and so is any party they are the last member of.
 * Everything else follows from the foreign keys: private rows cascade, shared
 * ones (recipes, meals, ratings, invites) keep their data with the user's id
 * set to null.
 */
export async function prepareUserDeletion(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const parties = await tx.party.findMany({
      where: { createdBy: userId },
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
        await tx.party.update({ where: { id: party.id }, data: { createdBy: heir } });
      } else {
        await tx.party.delete({ where: { id: party.id } });
      }
    }

    // A party they joined and are the last member of would be left empty
    // (the old cleanup_empty_party trigger deleted it).
    await tx.party.deleteMany({
      where: { members: { some: { userId }, none: { userId: { not: userId } } } },
    });
  });
}

import { prisma } from "@nom-nom/db";
import { auth } from "@/lib/auth";
import { deletePrefix } from "@/server/api/storage";

/**
 * Deletes the caller's account (the old delete-account edge function).
 *
 * 1. Photos first. Foreign keys clean up Postgres but cannot reach the bucket,
 *    and once the rows are gone nothing names the objects any more. A failure
 *    here throws before anything is deleted, so a retry is cheap; reporting
 *    success while the person's photos remain is the worse outcome. What goes:
 *    the profile photos, and the photos of every party that will be deleted
 *    with the account (theirs or joined, with no other member; see
 *    `prepareUserDeletion`). Meals and recipes outlive the account (their
 *    creator is set to null), so their photos stay with them.
 * 2. The user, through Better Auth's internal adapter, so its database hooks
 *    run (`prepareUserDeletion` hands parties over) and its sessions and
 *    accounts go too. The foreign keys do the rest.
 */
export async function deleteAccount(uid: string): Promise<void> {
  const doomedParties = await prisma.party.findMany({
    // Theirs with nobody else in it, or one they are the last member of.
    where: {
      members: { none: { userId: { not: uid } } },
      OR: [{ createdBy: uid }, { members: { some: { userId: uid } } }],
    },
    select: { id: true },
  });

  await deletePrefix("profile-photos", uid);
  for (const party of doomedParties) await deletePrefix("party-photos", party.id);

  const context = await auth.$context;
  await context.internalAdapter.deleteUser(uid);
}

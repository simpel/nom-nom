import { z } from "zod";
import { prisma } from "@nom-nom/db";
import { badRequest, notFound } from "@/server/api/errors";
import { deleteObject, keysBelongTo } from "@/server/api/storage";

const name = z.string().trim().max(80);

/**
 * What a person may change on their own profile (profiles_update_own), in the
 * keys the app sends today. Strict: billing fields (subscription_status,
 * subscription_expires_at, revenuecat_app_user_id) belong to the RevenueCat
 * webhook and the free Pro claim (pro.ts), and ids and timestamps to the server, so any other key is a 400.
 */
export const profilePatch = z.strictObject({
  first_name: name.optional(),
  last_name: name.optional(),
  display_name: name.optional(),
  /** A key from POST /api/v1/files (area profile-photos, owner your id), or null to remove. */
  photo_path: z.string().max(300).nullable().optional(),
  unit_system: z.enum(["metric", "imperial"]).nullable().optional(),
  /** Marks onboarding done. The server's clock is used, and only the first call counts. */
  onboarding_completed_at: z.iso.datetime({ offset: true }).optional(),
  notify_meal_invite: z.boolean().optional(),
  notify_meal_rating: z.boolean().optional(),
  notify_party_invite: z.boolean().optional(),
  notify_party_activity: z.boolean().optional(),
  notify_recipe_like: z.boolean().optional(),
  notify_via_push: z.boolean().optional(),
  notify_via_email: z.boolean().optional(),
});

export type ProfilePatch = z.infer<typeof profilePatch>;

/** Applies `patch` to the caller's own profile and returns the updated row. */
export async function updateOwnProfile(uid: string, patch: ProfilePatch) {
  const current = await prisma.profile.findUnique({
    where: { id: uid },
    select: { photoPath: true, onboardingCompletedAt: true },
  });
  if (!current) throw notFound("Your profile");

  if (patch.photo_path && !keysBelongTo([patch.photo_path], "profile-photos", uid)) {
    throw badRequest("The photo must be one you uploaded to your own profile photos.", "invalid_photo");
  }

  const updated = await prisma.profile.update({
    where: { id: uid },
    data: {
      firstName: patch.first_name,
      lastName: patch.last_name,
      displayName: patch.display_name,
      photoPath: patch.photo_path,
      unitSystem: patch.unit_system,
      onboardingCompletedAt:
        patch.onboarding_completed_at && !current.onboardingCompletedAt ? new Date() : undefined,
      notifyMealInvite: patch.notify_meal_invite,
      notifyMealRating: patch.notify_meal_rating,
      notifyPartyInvite: patch.notify_party_invite,
      notifyPartyActivity: patch.notify_party_activity,
      notifyRecipeLike: patch.notify_recipe_like,
      notifyViaPush: patch.notify_via_push,
      notifyViaEmail: patch.notify_via_email,
    },
  });

  // A replaced or removed photo is no longer named by any row: drop the object.
  // Best effort, like the app's old `remove` call: the profile is already saved.
  const old = current.photoPath;
  if (patch.photo_path !== undefined && old && old !== patch.photo_path && keysBelongTo([old], "profile-photos", uid)) {
    await deleteObject(old).catch((error) => console.warn("[me] could not remove old profile photo", error));
  }

  return updated;
}

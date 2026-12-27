import { prisma, route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { deleteAccount } from "@/server/account/delete-account";
import { profilePatch, updateOwnProfile } from "@/server/account/profile";

/** Your own profile, private fields included. */
export const GET = route(async ({ user }) => {
  const profile = await prisma.profile.findUnique({ where: { id: user.id } });
  if (!profile) throw notFound("Your profile");
  return profile;
});

/**
 * Update your profile: names, photo, unit system, onboarding, notification
 * preferences (FoodStore+Profile). Returns the updated row.
 */
export const PATCH = route(async ({ user, body }) => updateOwnProfile(user.id, await body(profilePatch)));

/** Delete your account and everything private in it (the delete-account function). */
export const DELETE = route(async ({ user }) => {
  await deleteAccount(user.id);
});

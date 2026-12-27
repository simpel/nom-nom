import { route } from "@/server/api/handler";
import { hideEmailMatch } from "@/server/api/invite-privacy";
import { createMealInvite } from "@/server/meals/invites";
import { newInvite } from "@/server/meals/schemas";

/**
 * Asks someone to rate a meal: `{ meal_id, invitee_id }` for an account
 * (FoodStore.askToRate) or `{ meal_id, invitee_email }` (FoodStore.invite).
 * 409 when they were already asked.
 */
export const POST = route(async ({ user, body }) =>
  hideEmailMatch(await createMealInvite(user, await body(newInvite)), user.id),
);

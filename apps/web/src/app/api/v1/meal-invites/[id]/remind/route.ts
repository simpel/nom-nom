import { route } from "@/server/api/handler";
import { hideEmailMatch } from "@/server/api/invite-privacy";
import { remindMealInvite } from "@/server/meals/invites";

type Params = { id: string };

/**
 * "Remind {name}" (FoodStore.remindToRate, the remind_meal_invite RPC): the
 * cook or anyone sharing the meal's party, once a day per pending invite.
 * Returns the updated invite; 429 `{ code: "reminded_too_recently",
 * next_reminder_at }` inside the wait (the RPC's P0001).
 */
export const POST = route<Params>(async ({ user, params }) => {
  const result = await remindMealInvite(user, params.id);
  return result instanceof Response ? result : hideEmailMatch(result, user.id);
});

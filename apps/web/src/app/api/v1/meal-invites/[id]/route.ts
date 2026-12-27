import { prisma, route } from "@/server/api/handler";
import { forbidden } from "@/server/api/errors";
import { visibleInviteOr404 } from "@/server/meals/guards";
import { invitePatch } from "@/server/meals/schemas";

type Params = { id: string };

/**
 * Accepts or declines an invite (FoodStore.setInviteStatus / decline): the
 * invitee only. `responded_at` is set here.
 */
export const PATCH = route<Params>(async ({ user, params, body }) => {
  const { status } = await body(invitePatch);
  const invite = await visibleInviteOr404(user.id, params.id);
  if (invite.inviteeId !== user.id) throw forbidden("Only the person asked can answer an invite.");
  return prisma.mealInvite.update({ where: { id: invite.id }, data: { status, respondedAt: new Date() } });
});

/** Withdraws an invite (FoodStore.revoke(invite:), meal_invites_delete): the inviter only. */
export const DELETE = route<Params>(async ({ user, params }) => {
  const invite = await visibleInviteOr404(user.id, params.id);
  if (invite.inviterId !== user.id) throw forbidden("Only the person who asked can withdraw an invite.");
  await prisma.mealInvite.delete({ where: { id: invite.id } });
});

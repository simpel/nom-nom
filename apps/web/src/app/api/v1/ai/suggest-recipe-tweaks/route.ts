import { z } from "zod";
import { route } from "@/server/api/handler";
import { suggestTweaks } from "@/server/recipes/tweaks";

const body = z.object({ meal_id: z.uuid(), force: z.boolean().optional().default(false) });

/**
 * "Make it land next time" tips for a party meal (suggest-recipe-tweaks).
 * 402 without Pro, 404 for no party, 403 for a non-member, 409 before any rating.
 */
export const POST = route(async ({ user, body: read }) => {
  const { meal_id, force } = await read(body);
  return Response.json(await suggestTweaks(user, meal_id, force));
});

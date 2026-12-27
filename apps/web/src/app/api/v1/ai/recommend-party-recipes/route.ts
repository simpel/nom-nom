import { z } from "zod";
import { route } from "@/server/api/handler";
import { recommendForParty } from "@/server/recipes/recommendations";

const body = z.object({ party_id: z.uuid(), force: z.boolean().optional().default(false) });

/** The party's AI recipe picks (recommend-party-recipes). Members only: 404 unseen party, 403 non-member. */
export const POST = route(async ({ user, body: read }) => {
  const { party_id, force } = await read(body);
  return Response.json(await recommendForParty(user, party_id, force));
});

import { z } from "zod";
import { route } from "@/server/api/handler";
import { suggestParties } from "@/server/parties/suggestions";

const page = z.object({
  limit: z.coerce.number().int().min(0).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
});

/** A page of public parties to follow, most like your own first (suggest_parties). */
export const GET = route(async ({ user, query }) => {
  const { limit, offset } = query(page);
  return suggestParties(user.id, limit, offset);
});

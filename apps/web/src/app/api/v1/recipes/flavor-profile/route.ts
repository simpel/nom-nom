import { z } from "zod";
import { route } from "@/server/api/handler";
import { notFound } from "@/server/api/errors";
import { flavorProfile } from "@/server/admin/flavor-profile";
import { canSeeFlavorProfile } from "@/server/recipes/flavor-access";

const query = z.object({ scope: z.enum(["party", "person"]), id: z.uuid() });

/**
 * get_flavor_profile(p_scope, p_id): how a party, or one person or eater,
 * likes each canonical ingredient. `?scope=party|person&id=…`.
 */
export const GET = route(async ({ user, query: q }) => {
  const { scope, id } = q(query);
  if (!(await canSeeFlavorProfile(user, scope, id))) throw notFound("That profile");
  return Response.json(await flavorProfile(scope, id));
});

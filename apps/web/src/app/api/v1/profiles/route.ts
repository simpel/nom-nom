import { z } from "zod";
import { route } from "@/server/api/handler";
import { badRequest } from "@/server/api/errors";
import { readProfiles } from "@/server/api/profiles";

const MAX_IDS = 500;
const ids = z.object({ ids: z.string().min(1) });

/**
 * Profiles by id: `?ids=<uuid>,<uuid>` (FoodStore.loadProfiles). Everyone's
 * profile is readable (profiles_select); billing fields only on your own.
 */
export const GET = route(async ({ user, query }) => {
  const wanted = query(ids).ids.split(",").map((id) => id.trim()).filter(Boolean);
  if (wanted.length > MAX_IDS) throw badRequest(`Ask for at most ${MAX_IDS} profiles at a time.`);
  if (!wanted.every((id) => z.uuid().safeParse(id).success)) throw badRequest("Every id must be a UUID.");
  return readProfiles(user.id, wanted);
});

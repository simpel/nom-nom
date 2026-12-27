/**
 * Background work the old database triggers started through pg_net: pushes,
 * embeddings, ingredient canonicalisation, recipe step analysis, photo
 * generation. Phase 4 runs these on a pg-boss worker; until then `enqueue`
 * only records what would run, so API code can already call it at the right
 * moments.
 */
export type JobName =
  | "push-notification" // { notificationId }
  | "embed-recipe" // { recipeId }
  | "canonicalize-ingredients" // { recipeId }
  | "analyze-recipe-steps" // { recipeId }
  | "generate-recipe-photo" // { recipeId }
  | "generate-category-photo" // { categoryId }
  | "delete-category-photo" // { key }
  | "notify-invitees" // { mealId } or { partyInviteId }
  | "party-insight"; // { partyId }

export const enqueued: { name: JobName; data: Record<string, unknown> }[] = [];

export async function enqueue(name: JobName, data: Record<string, unknown>): Promise<void> {
  enqueued.push({ name, data });
  if (enqueued.length > 1000) enqueued.shift();
  if (process.env.NODE_ENV !== "test") console.info(`[jobs] ${name}`, JSON.stringify(data));
}

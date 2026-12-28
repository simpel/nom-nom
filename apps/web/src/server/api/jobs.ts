import { PgBoss } from "pg-boss";

/**
 * Background work the old database triggers started through pg_net: pushes,
 * invite emails, embeddings, ingredient canonicalisation, recipe step
 * analysis, category photos. `enqueue` puts a job on a pg-boss queue in the
 * app's own Postgres (schema `pgboss`); the worker (src/worker) runs it.
 *
 * Jobs are sent after the caller's transaction, so a handler must cope with
 * its row being gone (do nothing) and with running twice (be idempotent).
 */
export const JOBS = {
  "push-notification": { retryLimit: 3 }, // { notificationId }
  "notify-invitees": { retryLimit: 3 }, // { mealId, mealInviteId }
  "embed-recipe": { retryLimit: 5 }, // { recipeId }
  "canonicalize-ingredients": { retryLimit: 5 }, // { recipeId }
  "analyze-recipe-steps": { retryLimit: 5 }, // { recipeId }
  "generate-category-photo": { retryLimit: 3 }, // { categoryId }
  "delete-category-photo": { retryLimit: 5 }, // { key }
  "party-insights": { retryLimit: 1 }, // scheduled, no data
} as const;

export type JobName = keyof typeof JOBS;

/** What tests see instead of a queue (NODE_ENV=test sends nothing). */
export const enqueued: { name: JobName; data: Record<string, unknown> }[] = [];

let boss: Promise<PgBoss> | undefined;

/** A started pg-boss for sending: no schedules or maintenance (the worker runs those). */
function producer(): Promise<PgBoss> {
  boss ??= (async () => {
    const instance = new PgBoss({ connectionString: process.env.DATABASE_URL, schedule: false, max: 3 });
    instance.on("error", (error) => console.error("[jobs] pg-boss", error));
    await instance.start();
    await ensureQueues(instance);
    return instance;
  })().catch((error) => {
    boss = undefined;
    throw error;
  });
  return boss;
}

/** Creates any missing queue: sending to a queue that doesn't exist fails. Safe to run from both sides. */
export async function ensureQueues(instance: PgBoss): Promise<void> {
  for (const [name, options] of Object.entries(JOBS)) {
    if (await instance.getQueue(name)) continue;
    await instance.createQueue(name, { retryLimit: options.retryLimit, retryBackoff: true }).catch(async (error) => {
      // Another instance created it in between.
      if (!(await instance.getQueue(name))) throw error;
    });
  }
}

export async function enqueue(name: JobName, data: Record<string, unknown>): Promise<void> {
  if (process.env.NODE_ENV === "test") {
    enqueued.push({ name, data });
    if (enqueued.length > 5000) enqueued.shift();
    return;
  }
  try {
    await (await producer()).send(name, data, { retryLimit: JOBS[name].retryLimit, retryBackoff: true });
  } catch (error) {
    // A lost background job must not fail the request that caused it.
    console.error(`[jobs] could not queue ${name}`, JSON.stringify(data), error);
  }
}

import { PgBoss } from "pg-boss";
import { JOBS, ensureQueues, type JobName } from "@/server/api/jobs";
import { handlers } from "./handlers";

/**
 * The background worker: one process next to the web app, same image and
 * database (`node apps/web/dist/worker.mjs`). It runs every queued job and the
 * schedules below, and stops gracefully on SIGTERM (Coolify redeploys).
 */

/** Cron schedules (UTC), as the old Vercel cron ran them. */
const SCHEDULES: { name: JobName; cron: string }[] = [{ name: "party-insights", cron: "0 0 * * *" }];

/** How many jobs of a queue run at once in this process. AI calls are slow, pushes are not. */
const CONCURRENCY: Partial<Record<JobName, number>> = { "push-notification": 5, "notify-invitees": 3, "embed-recipe": 3 };

async function main() {
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, max: 10 });
  boss.on("error", (error) => console.error("[worker] pg-boss", error));
  await boss.start();
  await ensureQueues(boss);

  for (const name of Object.keys(JOBS) as JobName[]) {
    const handler = await handlers[name]();
    await boss.work(name, { localConcurrency: CONCURRENCY[name] ?? 1 }, async ([job]) => {
      const started = Date.now();
      try {
        await handler((job.data ?? {}) as Record<string, unknown>);
        console.info(`[worker] ${name} ${job.id} done in ${Date.now() - started} ms`);
      } catch (error) {
        console.error(`[worker] ${name} ${job.id} failed`, error);
        throw error;
      }
    });
  }
  for (const { name, cron } of SCHEDULES) await boss.schedule(name, cron);
  console.info(`[worker] running ${Object.keys(JOBS).length} queues`);

  const stop = async (signal: string) => {
    console.info(`[worker] ${signal}: finishing active jobs`);
    await boss.stop({ graceful: true, timeout: 60_000 });
    process.exit(0);
  };
  process.once("SIGTERM", () => void stop("SIGTERM"));
  process.once("SIGINT", () => void stop("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] failed to start", error);
  process.exit(1);
});

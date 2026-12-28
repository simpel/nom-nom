import type { JobName } from "@/server/api/jobs";

/**
 * One handler per queue. A handler gets the job's data, does the work and
 * returns; throwing makes pg-boss retry it (with backoff, up to the queue's
 * retryLimit). Handlers live in src/server/jobs/<name>.ts so the API's tests
 * can call them too.
 */
export type Handler = (data: Record<string, unknown>) => Promise<void>;

export const handlers: Record<JobName, () => Promise<Handler>> = {
  "push-notification": async () => (await import("@/server/jobs/push-notification")).run,
  "notify-invitees": async () => (await import("@/server/jobs/notify-invitees")).run,
  "embed-recipe": async () => (await import("@/server/jobs/embed-recipe")).run,
  "canonicalize-ingredients": async () => (await import("@/server/jobs/canonicalize-ingredients")).run,
  "analyze-recipe-steps": async () => (await import("@/server/jobs/analyze-recipe-steps")).run,
  "generate-category-photo": async () => (await import("@/server/jobs/generate-category-photo")).run,
  "delete-category-photo": async () => (await import("@/server/jobs/delete-category-photo")).run,
  "party-insights": async () => (await import("@/server/jobs/party-insights")).run,
};

import { afterAll, describe, expect, it } from "vitest";
import { PgBoss } from "pg-boss";
import { ensureQueues, JOBS } from "@/server/api/jobs";
import { putObject, signedUrl } from "@/server/api/storage";
import { handlers } from "./handlers";

// The real queue: a job sent to pg-boss in the test database is picked up by
// a worker and run by its handler (here delete-category-photo, which needs no AI).

const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, max: 2 });
afterAll(() => boss.stop({ graceful: false }));

describe("job queue", () => {
  it("creates every queue and runs a sent job through its handler", async () => {
    await boss.start();
    await ensureQueues(boss);
    await ensureQueues(boss); // idempotent
    for (const name of Object.keys(JOBS)) expect(await boss.getQueue(name)).toBeTruthy();

    const key = await putObject("category-photos", `queue-test-${Date.now()}`, new Uint8Array([1, 2, 3]), "image/jpeg");
    expect((await fetch(await signedUrl(key))).status).toBe(200);

    const run = await handlers["delete-category-photo"]();
    const done = new Promise<void>((resolve, reject) => {
      void boss.work("delete-category-photo", async ([job]) => {
        try {
          await run(job.data as Record<string, unknown>);
          resolve();
        } catch (error) {
          reject(error);
          throw error;
        }
      });
    });
    await boss.send("delete-category-photo", { key });
    await done;
    expect((await fetch(await signedUrl(key))).status).toBe(404);
  });
});

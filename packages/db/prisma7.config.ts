import { config as loadDotenv } from "dotenv";
import { defineConfig } from "@prisma/prisma7/config";

// Which database the Prisma CLI acts on, printed on every run. `packages/db/.env`
// fills in DATABASE_URL when the environment has none, so a bare `db:migrate`
// or `db:reset` quietly targets whatever that file says. Printing the host and
// where it came from makes that visible without guessing which hosts are
// production. (Same guard as camic-health.)
const fromEnvironment = Boolean(process.env.DATABASE_URL);
loadDotenv();
const url = process.env.DATABASE_URL;

/** Host and database only, never the credentials. */
function describe(target: string | undefined): string {
  if (!target) return "(unset)";
  const match = target.match(/@([^/?]+)\/([^?]+)/);
  return match ? `${match[1]}/${match[2]}` : "(unparseable)";
}

if (url) {
  const source = fromEnvironment ? "environment" : "packages/db/.env";
  console.log(`[prisma7] target: ${describe(url)} (from ${source})`);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed/index.ts",
  },
  datasource: {
    url,
  },
});

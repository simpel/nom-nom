import { PrismaPg } from "@prisma/adapter-pg";
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import { Pool } from "pg";
import { PrismaClient } from "../generated/prisma/client";
import type { Contract } from "../generated/prisma8/contract";
import contractJson from "../generated/prisma8/contract.json" with { type: "json" };

// Prisma 7 owns the migrations, so the database has no Prisma 8 signature yet:
// expected, not worth a warning in every process.
const log = {
  info: console.info,
  error: console.error,
  warn: (event: unknown) => {
    if ((event as { code?: string } | null)?.code !== "CONTRACT.SIGNATURE_MISSING") console.warn(event);
  },
};

function connect(url: string | undefined) {
  // One pool for both clients, so running two doesn't double the connections.
  const pool = new Pool({ connectionString: url });
  return {
    url,
    prisma: new PrismaClient({ adapter: new PrismaPg(pool) }),
    orm: postgres({ contract: contractFromJson<Contract>(contractJson), pg: pool, log }),
  };
}

const globalForDb = globalThis as unknown as { nomnomDb?: ReturnType<typeof connect> };

/**
 * One pair of clients per process. The dev server keeps them across reloads,
 * until DATABASE_URL changes (it reloads `.env.local` while running).
 */
const url = process.env.DATABASE_URL;
const kept = globalForDb.nomnomDb;
const clients = kept && kept.url === url ? kept : connect(url);

if (process.env.NODE_ENV !== "production") {
  globalForDb.nomnomDb = clients;
}

/** Prisma 7. Being replaced by `db`; don't use it in new code. */
export const prisma = clients.prisma;

/** Prisma 8: `db.orm.public.<Model>`. */
export const db = clients.orm;

export * from "../generated/prisma/client";

export { isLocalDatabase } from "./local";
export { setUpNewAccount, prepareUserDeletion } from "./accounts";

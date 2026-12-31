import { config as loadDotenv } from "dotenv";
import { definePrismaConfig } from "prisma/config";
import {
  defineConfig as definePostgresConfig,
  postgres17,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";

// Prisma 8, side by side with Prisma 7 (prisma7.config.ts) while queries move
// over. It only emits the typed contract its client reads, from the schema copy
// scripts/prisma8-schema.mjs makes. Prisma 7 still owns the migrations, so never
// run `prisma db migrate` or `prisma db update` here.
loadDotenv();

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: prisma7Schema("generated/prisma8/schema.prisma", {
      requiredCapabilities: [...postgres17, ...postgresDriver],
    }),
    output: "generated/prisma8",
    db: { connection: process.env.DATABASE_URL },
  }),
});

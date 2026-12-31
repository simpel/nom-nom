// Writes generated/prisma8/schema.prisma: the Prisma 7 schema without its
// partial unique indexes (`@@unique([...], where: ...)`), which Prisma 8 cannot
// read from a Prisma 7 schema. They stay in the database, where Prisma 7's
// migrations put them; the Prisma 8 client just doesn't know about them.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const schema = readFileSync(new URL("prisma/schema.prisma", root), "utf8");
const out = new URL("generated/prisma8/", root);

mkdirSync(out, { recursive: true });
writeFileSync(new URL("schema.prisma", out), schema.replace(/^\s*@@unique\(\[[^\]]*\],\s*where:.*\n/gm, ""));

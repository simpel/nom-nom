import type { PrismaClient } from "../../generated/prisma/client";

type Row = Record<string, unknown>;

/**
 * Upserts JSON rows into a table by column name (snake_case, as the fixtures
 * hold them). Only keys that are columns of the table are written, so a
 * fixture may carry columns the schema dropped. A NOT NULL `updated_at` the
 * fixture lacks is filled with now(): Prisma sets @updatedAt itself, so the
 * column has no database default.
 */
export async function insertRows(
  prisma: PrismaClient,
  table: string,
  rows: Row[],
  conflict: string[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const columns = await prisma.$queryRaw<{ name: string }[]>`
    select column_name as name from information_schema.columns
    where table_schema = 'public' and table_name = ${table}`;
  const known = new Set(columns.map((c) => c.name));
  const present = [...new Set(rows.flatMap(Object.keys))].filter((k) => known.has(k));
  const fillUpdatedAt = known.has("updated_at") && !present.includes("updated_at");

  const target = [...present, ...(fillUpdatedAt ? ["updated_at"] : [])];
  const source = [...present.map((c) => `"${c}"`), ...(fillUpdatedAt ? ["now()"] : [])];
  const updates = target
    .filter((c) => !conflict.includes(c))
    .map((c) => `"${c}" = excluded."${c}"`);

  const sql = `
    insert into "${table}" (${target.map((c) => `"${c}"`).join(", ")})
    select ${source.join(", ")} from json_populate_recordset(null::"${table}", $1::json)
    on conflict (${conflict.map((c) => `"${c}"`).join(", ")})
    ${updates.length ? `do update set ${updates.join(", ")}` : "do nothing"}`;

  return prisma.$executeRawUnsafe(sql, JSON.stringify(rows));
}

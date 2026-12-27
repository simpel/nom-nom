import { Prisma } from "@nom-nom/db";

/**
 * Rows go out in the shape the iOS models decode, which is the database's:
 * snake_case keys (every Prisma field maps to its column name by this rule),
 * ISO dates, Decimal as number, bigint as number.
 */
export function toJson(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (Prisma.Decimal.isDecimal(value)) return (value as Prisma.Decimal).toNumber();
  if (typeof value === "bigint") return Number(value);
  if (Array.isArray(value)) return value.map(toJson);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) out[snake(key)] = toJson(v);
    return out;
  }
  return value;
}

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

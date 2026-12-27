import { randomUUID } from "node:crypto";
import { afterAll, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { auth } from "@/lib/auth";

/**
 * Helpers for /api/v1 integration tests: real users signed in through Better
 * Auth (email code, bearer token, no Origin header, like the iOS app) against
 * the real database. Every user made here is deleted after the file runs;
 * shared rows that outlive their owner (recipes, meals) are removed too.
 */

const run = randomUUID().slice(0, 8);
const madeUsers: string[] = [];
const codes = new Map<string, string>();

vi.spyOn(console, "log").mockImplementation((line: unknown) => {
  const match = String(line).match(/sign-in code for (\S+): (\d{6})/);
  if (match) codes.set(match[1], match[2]);
});

afterAll(async () => {
  if (!madeUsers.length) return;
  await prisma.meal.deleteMany({ where: { OR: [{ createdBy: { in: madeUsers } }, { createdBy: null, recipe: { ownerId: null } }] } });
  await prisma.recipe.deleteMany({ where: { ownerId: { in: madeUsers } } });
  await prisma.party.deleteMany({ where: { members: { some: { userId: { in: madeUsers } } } } });
  await prisma.party.deleteMany({ where: { createdBy: { in: madeUsers } } });
  await prisma.user.deleteMany({ where: { id: { in: madeUsers } } });
});

export type TestUser = { id: string; email: string; token: string; name: string };

/** Signs a new user in by email code. `name` becomes their display name. */
export async function makeUser(name = "user"): Promise<TestUser> {
  const email = `${name.toLowerCase().replace(/[^a-z0-9]/g, "")}-${randomUUID().slice(0, 6)}-${run}@test.nomnom`;
  await authCall("/email-otp/send-verification-otp", { email, type: "sign-in" });
  const response = await authCall("/sign-in/email-otp", { email, otp: codes.get(email) });
  const token = response.headers.get("set-auth-token");
  if (!response.ok || !token) throw new Error(`sign-in failed for ${email}: ${response.status}`);
  const { user } = await response.json();
  madeUsers.push(user.id);
  await prisma.profile.update({ where: { id: user.id }, data: { displayName: name } });
  return { id: user.id, email, token, name };
}

async function authCall(path: string, body: unknown) {
  return auth.handler(
    new Request(`http://localhost:3060/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

type RouteFn = (req: Request, ctx: { params: Promise<any> }) => Promise<Response>;

/**
 * Calls a route handler as `as` (or signed out with `as: null`) and returns
 * the status and parsed JSON:
 *
 *   const res = await call(POST, { as: ada, body: { name: "Soup" } });
 *   const res = await call(GET, { as: ada, params: { id }, query: { since: "…" } });
 */
export async function call(
  handler: RouteFn,
  opts: { as: TestUser | null; body?: unknown; params?: Record<string, unknown>; query?: Record<string, string>; method?: string; form?: FormData },
): Promise<{ status: number; json: any }> {
  const url = new URL("http://localhost:3060/api/v1/test");
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  const headers: Record<string, string> = {};
  if (opts.as) headers.authorization = `Bearer ${opts.as.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const response = await handler(
    new Request(url, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    }),
    { params: Promise.resolve(opts.params ?? {}) },
  );
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

/** A unique suffix for names that must not collide between runs. */
export const unique = (label: string) => `${label}-${randomUUID().slice(0, 8)}`;

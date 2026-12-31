import { db } from "@nom-nom/db";
import { auth } from "@/lib/auth";

/** Every seeded test account (packages/db/prisma/seed/dev/users.json) has this domain, and no real one does. */
const TEST_DOMAIN = "@foodlog.test";

export type DevUser = { id: string; name: string; email: string; role: string };

/** The seeded test users, admins first, then by name. */
export async function devUsers(): Promise<DevUser[]> {
  const users = await db.orm.public.User.select("id", "name", "email", "role")
    .where((u) => u.email.like(`%${TEST_DOMAIN}`))
    .orderBy((u) => u.name.asc())
    .all();
  return users
    .map((u) => ({ ...u, role: u.role ?? "user" }))
    .sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin"));
}

/**
 * Signs a test user in through the normal email-code endpoint with a code made
 * here, so cookies, the bearer token and the session hooks are the real ones.
 * Null when `email` is not a seeded test user.
 */
export async function signInAsDevUser(email: string, req: Request): Promise<Response | null> {
  if (!(await devUsers()).some((u) => u.email === email)) return null;
  const otp = await auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });

  const headers = new Headers({ "content-type": "application/json" });
  for (const name of ["origin", "referer", "host", "user-agent"]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  return auth.handler(
    new Request(new URL("/api/auth/sign-in/email-otp", req.url), {
      method: "POST",
      headers,
      body: JSON.stringify({ email, otp }),
    }),
  );
}

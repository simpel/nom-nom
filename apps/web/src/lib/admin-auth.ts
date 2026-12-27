import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/lib/auth";

type AdminUser = Session["user"];

/**
 * The signed-in user if their role is `admin`, else null. Never trust the
 * layout alone: pages, route handlers and server actions each call one of the
 * helpers below.
 */
export async function getAdminUser(): Promise<AdminUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.role === "admin" ? session.user : null;
}

/** For pages and server actions: send everyone who is not an admin to the login page. */
export async function requireAdmin(): Promise<AdminUser> {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** For route handlers: a 403 response to return, or null for an admin. */
export async function adminGuard(): Promise<NextResponse | null> {
  const user = await getAdminUser();
  return user ? null : NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

import { z } from "zod";
import { devSignInEnabled } from "@/server/dev/enabled";
import { devUsers, signInAsDevUser } from "@/server/dev/sign-in";

export const dynamic = "force-dynamic";

const body = z.object({ email: z.email() });
const notFound = () => Response.json({ error: "That was not found.", code: "not_found" }, { status: 404 });

/** The seeded test users, for the web's and the iOS app's dev login. Local development only. */
export async function GET() {
  if (!devSignInEnabled()) return notFound();
  return Response.json(await devUsers());
}

/** Signs in as a test user without a code. Answers what /api/auth/sign-in/email-otp does. */
export async function POST(req: Request) {
  if (!devSignInEnabled()) return notFound();
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send an email.", code: "invalid" }, { status: 400 });
  return (await signInAsDevUser(parsed.data.email, req)) ?? notFound();
}

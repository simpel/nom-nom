import { prisma } from "@nom-nom/db";

export const dynamic = "force-dynamic";

/** Liveness for Docker and the deploy workflow: the app answers and reaches Postgres. */
export async function GET() {
  try {
    await prisma.$queryRaw`select 1`;
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

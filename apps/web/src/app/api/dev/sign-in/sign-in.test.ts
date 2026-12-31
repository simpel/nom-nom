import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { auth } from "@/lib/auth";
import { GET, POST } from "./route";

const email = "dev-login-test@foodlog.test";
const post = (address: string, origin?: string) =>
  POST(
    new Request("http://localhost:3060/api/dev/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json", ...(origin ? { origin, cookie: "x=1" } : {}) },
      body: JSON.stringify({ email: address }),
    }),
  );

beforeAll(async () => {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.user.create({ data: { name: "Dev", email, emailVerified: true, role: "admin" } });
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => prisma.user.deleteMany({ where: { email } }));

describe("/api/dev/sign-in", () => {
  it("lists test users and signs one in, in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const users = await (await GET()).json();
    expect(users).toContainEqual(expect.objectContaining({ email, role: "admin" }));

    const res = await post(email, "http://localhost:3060");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("session_token");
    const token = res.headers.get("set-auth-token");
    const session = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
    expect(session?.user).toMatchObject({ email, role: "admin" });
  });

  it("refuses accounts that are not test users", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect((await post("app@nomnom.casa")).status).toBe(404);
    expect((await post("nobody@foodlog.test")).status).toBe(404);
  });

  it("does not exist outside development or on a remote database", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await GET()).status).toBe(404);
    expect((await post(email)).status).toBe(404);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@db.example.com:5432/nomnom");
    expect((await GET()).status).toBe(404);
    expect((await post(email)).status).toBe(404);
  });
});

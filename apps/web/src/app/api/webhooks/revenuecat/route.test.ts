import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser } from "@/server/test/helpers";
import { POST } from "./route";
import { safeEqual, statusFor } from "./status";

const SECRET = "Bearer rc-test-secret";

beforeEach(() => {
  process.env.REVENUECAT_WEBHOOK_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.REVENUECAT_WEBHOOK_SECRET;
  delete process.env.REVENUECAT_ACCEPT_SANDBOX;
});

async function hook(body: unknown, authorization: string | null = SECRET) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (authorization !== null) headers.authorization = authorization;
  const response = await POST(
    new Request("http://localhost:3060/api/webhooks/revenuecat", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: response.status, json: await response.json() };
}

const later = () => Date.now() + 30 * 86_400_000;

describe("statusFor", () => {
  it("maps events to a status, or to nothing", () => {
    const now = 1_000;
    expect(statusFor({ type: "INITIAL_PURCHASE", expiration_at_ms: 2_000 }, now)).toBe("active");
    expect(statusFor({ type: "RENEWAL", expiration_at_ms: 500 }, now)).toBe("expired");
    expect(statusFor({ type: "CANCELLATION", expiration_at_ms: 2_000 }, now)).toBe("canceled");
    expect(statusFor({ type: "CANCELLATION", expiration_at_ms: 500 }, now)).toBe("expired");
    expect(statusFor({ type: "EXPIRATION" }, now)).toBe("expired");
    expect(statusFor({ type: "BILLING_ISSUE" }, now)).toBeNull();
    expect(safeEqual("a", "a")).toBe(true);
    expect(safeEqual("a", "ab")).toBe(false);
  });
});

describe("POST /api/webhooks/revenuecat", () => {
  it("rejects a wrong or missing authorization header, and everything without a secret set", async () => {
    const event = { event: { type: "TEST" } };
    expect((await hook(event, "Bearer wrong")).status).toBe(401);
    expect((await hook(event, null)).status).toBe(401);
    delete process.env.REVENUECAT_WEBHOOK_SECRET;
    expect(await hook(event)).toEqual({ status: 401, json: { error: "Unauthorized" } });
  });

  it("returns 400 for bad JSON or no event", async () => {
    expect((await hook("{nope")).status).toBe(400);
    expect(await hook({})).toEqual({ status: 400, json: { error: "Missing event" } });
  });

  it("mirrors a purchase, a cancellation and an expiry onto the profile", async () => {
    const ada = await makeUser("Ada");
    const expires = later();

    expect(await hook({ event: { type: "INITIAL_PURCHASE", app_user_id: ada.id, expiration_at_ms: expires, environment: "PRODUCTION" } }))
      .toEqual({ status: 200, json: { success: true, status: "active" } });
    let row = await prisma.profile.findUniqueOrThrow({ where: { id: ada.id } });
    expect(row).toMatchObject({ subscriptionStatus: "active", revenuecatAppUserId: ada.id });
    expect(row.subscriptionExpiresAt?.getTime()).toBe(expires);

    await hook({ event: { type: "CANCELLATION", app_user_id: ada.id, expiration_at_ms: expires } });
    row = await prisma.profile.findUniqueOrThrow({ where: { id: ada.id } });
    expect(row.subscriptionStatus).toBe("canceled");

    await hook({ event: { type: "EXPIRATION", app_user_id: ada.id, expiration_at_ms: null } });
    row = await prisma.profile.findUniqueOrThrow({ where: { id: ada.id } });
    expect(row).toMatchObject({ subscriptionStatus: "expired", subscriptionExpiresAt: null });
  });

  it("acknowledges without acting: sandbox, anonymous ids, unknown users and informational events", async () => {
    const ada = await makeUser("Ada");
    const purchase = { type: "INITIAL_PURCHASE", app_user_id: ada.id, expiration_at_ms: later() };

    expect((await hook({ event: { ...purchase, environment: "SANDBOX" } })).json).toEqual({ ignored: "sandbox" });
    expect((await hook({ event: { ...purchase, app_user_id: "$RCAnonymousID:abc" } })).json).toEqual({ ignored: "non-uuid app_user_id" });
    expect((await hook({ event: { ...purchase, app_user_id: crypto.randomUUID() } })).json).toEqual({ ignored: "no profile" });
    expect((await hook({ event: { ...purchase, type: "BILLING_ISSUE" } })).json).toEqual({ ignored: "BILLING_ISSUE" });
    expect((await prisma.profile.findUniqueOrThrow({ where: { id: ada.id } })).subscriptionStatus).toBeNull();

    process.env.REVENUECAT_ACCEPT_SANDBOX = "true";
    expect((await hook({ event: { ...purchase, environment: "SANDBOX" } })).json).toEqual({ success: true, status: "active" });
  });
});

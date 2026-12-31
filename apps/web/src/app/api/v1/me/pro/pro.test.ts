import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { hasPro } from "@/server/api/access";
import { call, makeUser } from "@/server/test/helpers";
import { POST } from "./route";

describe("/api/v1/me/pro", () => {
  beforeEach(() => vi.stubEnv("PRO_PAYMENTS_ENABLED", ""));
  afterEach(() => vi.unstubAllEnvs());

  it("needs a signed-in caller", async () => {
    expect((await call(POST, { as: null, method: "POST" })).status).toBe(401);
  });

  it("turns Pro on for the caller only, with no expiry", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const { status, json } = await call(POST, { as: ada, method: "POST" });
    expect(status).toBe(200);
    expect(json).toMatchObject({ id: ada.id, subscription_status: "active", subscription_expires_at: null, revenuecat_app_user_id: null });
    expect(await hasPro(ada.id)).toBe(true);
    expect(await hasPro(bob.id)).toBe(false);
  });

  it("leaves a running subscription as it is and replaces a lapsed one", async () => {
    const ada = await makeUser("Ada");
    const until = new Date(Date.now() + 86_400_000);
    await prisma.profile.update({
      where: { id: ada.id },
      data: { subscriptionStatus: "canceled", subscriptionExpiresAt: until, revenuecatAppUserId: ada.id },
    });
    const running = await call(POST, { as: ada, method: "POST" });
    expect(running.json).toMatchObject({ subscription_status: "canceled", revenuecat_app_user_id: ada.id });

    await prisma.profile.update({ where: { id: ada.id }, data: { subscriptionExpiresAt: new Date(0) } });
    const lapsed = await call(POST, { as: ada, method: "POST" });
    expect(lapsed.json).toMatchObject({ subscription_status: "active", subscription_expires_at: null, revenuecat_app_user_id: null });
  });

  it("refuses once payments are on", async () => {
    vi.stubEnv("PRO_PAYMENTS_ENABLED", "true");
    const ada = await makeUser("Ada");
    const { status, json } = await call(POST, { as: ada, method: "POST" });
    expect(status).toBe(403);
    expect(json.code).toBe("payments_enabled");
    expect(await hasPro(ada.id)).toBe(false);
  });
});

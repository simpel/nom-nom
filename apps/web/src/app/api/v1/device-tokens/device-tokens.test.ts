import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { POST } from "./route";
import { DELETE } from "./[token]/route";

const token = () => randomBytes(32).toString("hex");

describe("/api/v1/device-tokens", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(POST, { as: null, body: { apns_token: token() } })).status).toBe(401);
  });

  it("registers your device, idempotently, and always as you (device_tokens_all_own)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const t = token();
    const first = await call(POST, { as: ada, body: { user_id: eve.id, apns_token: t, environment: "sandbox" } });
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ user_id: ada.id, apns_token: t, environment: "sandbox" });
    const again = await call(POST, { as: ada, body: { apns_token: t, environment: "production" } });
    expect(again.json.id).toBe(first.json.id);
    expect(again.json.environment).toBe("production");
    expect(await prisma.deviceToken.count({ where: { userId: eve.id } })).toBe(0);
  });

  it("moves a token to whoever registered it last", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const t = token();
    await call(POST, { as: ada, body: { apns_token: t } });
    await call(POST, { as: bob, body: { apns_token: t } });
    expect(await prisma.deviceToken.count({ where: { apnsToken: t, userId: ada.id } })).toBe(0);
    expect(await prisma.deviceToken.count({ where: { apnsToken: t, userId: bob.id } })).toBe(1);
  });

  it("rejects an invalid body", async () => {
    const ada = await makeUser("Ada");
    expect((await call(POST, { as: ada, body: {} })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { apns_token: "not hex!" } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { apns_token: token(), environment: "staging" } })).status).toBe(400);
  });

  it("unregisters only your own row", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const t = token();
    await prisma.deviceToken.create({ data: { userId: ada.id, apnsToken: t } });
    expect((await call(DELETE, { as: eve, method: "DELETE", params: { token: t } })).status).toBe(204);
    expect(await prisma.deviceToken.count({ where: { userId: ada.id, apnsToken: t } })).toBe(1);
    expect((await call(DELETE, { as: ada, method: "DELETE", params: { token: t } })).status).toBe(204);
    expect(await prisma.deviceToken.count({ where: { userId: ada.id, apnsToken: t } })).toBe(0);
    expect((await call(DELETE, { as: ada, method: "DELETE", params: { token: "zz" } })).status).toBe(400);
  });
});

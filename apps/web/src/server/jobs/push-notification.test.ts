import { generateKeyPairSync, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser } from "@/server/test/helpers";
import { pushPayload, run, wantsPush } from "./push-notification";
import { sendAll } from "./push/apns";

vi.mock("./push/apns", async (original) => ({ ...(await original<typeof import("./push/apns")>()), sendAll: vi.fn() }));
const send = vi.mocked(sendAll);

const pem = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const token = () => randomBytes(32).toString("hex");

beforeEach(() => {
  send.mockReset();
  process.env.APNS_KEY_ID = "KEY123";
  process.env.APNS_TEAM_ID = "TEAM456";
  process.env.APNS_PRIVATE_KEY = pem;
});
afterEach(() => {
  for (const name of ["APNS_KEY_ID", "APNS_TEAM_ID", "APNS_PRIVATE_KEY"]) delete process.env[name];
});

async function setUp() {
  const ada = await makeUser("Ada");
  const note = await prisma.notification.create({
    data: { userId: ada.id, kind: "rating_received", title: "New rating", body: "Bob rated Soup." },
  });
  return { ada, note };
}

describe("push preferences", () => {
  const all = {
    notifyMealInvite: true,
    notifyMealRating: true,
    notifyPartyInvite: true,
    notifyPartyActivity: true,
    notifyRecipeLike: true,
    notifyViaPush: true,
    notifyViaEmail: false,
  };
  it("needs the event's switch and the push channel", () => {
    expect(wantsPush("rating_request", all)).toBe(true);
    expect(wantsPush("rating_request", { ...all, notifyMealInvite: false })).toBe(false);
    expect(wantsPush("party_followed", { ...all, notifyPartyActivity: false })).toBe(false);
    expect(wantsPush("recipe_liked", { ...all, notifyRecipeLike: false })).toBe(false);
    expect(wantsPush("rating_received", { ...all, notifyMealInvite: false })).toBe(true);
    expect(wantsPush("party_invite", { ...all, notifyViaPush: false })).toBe(false);
  });

  it("puts mealId where the app looks for it", () => {
    const mealId = crypto.randomUUID();
    const payload = pushPayload({ kind: "rating_request", title: "How was it?", body: "Rate Soup", mealId, partyId: null, recipeId: null });
    expect(payload).toEqual({
      aps: { alert: { title: "How was it?", body: "Rate Soup" }, sound: "default", "thread-id": mealId },
      kind: "rating_request",
      mealId,
      partyId: null,
      recipeId: null,
    });
  });
});

describe("push-notification job", () => {
  it("returns quietly for a missing notification or a user without devices", async () => {
    await run({ notificationId: crypto.randomUUID() });
    const { note } = await setUp();
    await run({ notificationId: note.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends to each device on its environment's host and deletes dead tokens", async () => {
    const { ada, note } = await setUp();
    const [live, dead, prod] = [token(), token(), token()];
    await prisma.deviceToken.createMany({
      data: [
        { userId: ada.id, apnsToken: live, environment: "sandbox" },
        { userId: ada.id, apnsToken: dead, environment: "sandbox" },
        { userId: ada.id, apnsToken: prod, environment: "production" },
      ],
    });
    send.mockImplementation(async (_origin, _jwt, requests) =>
      requests.map((r) => (r.deviceToken === dead ? { status: 410, reason: "Unregistered" } : { status: 200 })),
    );

    await run({ notificationId: note.id });

    expect(send).toHaveBeenCalledTimes(2);
    const [sandbox, production] = send.mock.calls;
    expect(sandbox[0]).toBe("https://api.sandbox.push.apple.com");
    expect(sandbox[2].map((r) => r.deviceToken).sort()).toEqual([live, dead].sort());
    expect(production[0]).toBe("https://api.push.apple.com");
    expect(production[2][0]).toMatchObject({
      deviceToken: prod,
      payload: { aps: { alert: { title: "New rating", body: "Bob rated Soup." } }, kind: "rating_received" },
      headers: { "apns-topic": "se.joelsanden.nomnom", "apns-push-type": "alert", "apns-collapse-id": note.id },
    });
    const left = await prisma.deviceToken.findMany({ where: { userId: ada.id }, select: { apnsToken: true } });
    expect(left.map((d) => d.apnsToken).sort()).toEqual([live, prod].sort());
  });

  it("throws on a retryable failure, and not on a permanent one", async () => {
    const { ada, note } = await setUp();
    await prisma.deviceToken.create({ data: { userId: ada.id, apnsToken: token() } });

    send.mockResolvedValueOnce([{ status: 503, reason: "ServiceUnavailable" }]);
    await expect(run({ notificationId: note.id })).rejects.toThrow(/retry/);
    send.mockResolvedValueOnce([new Error("socket hang up")]);
    await expect(run({ notificationId: note.id })).rejects.toThrow(/socket hang up/);
    send.mockResolvedValueOnce([{ status: 400, reason: "PayloadTooLarge" }]);
    await expect(run({ notificationId: note.id })).resolves.toBeUndefined();
  });

  it("respects the user's settings, a read notification, and missing APNs settings", async () => {
    const { ada, note } = await setUp();
    await prisma.deviceToken.create({ data: { userId: ada.id, apnsToken: token() } });

    await prisma.profile.update({ where: { id: ada.id }, data: { notifyMealRating: false } });
    await run({ notificationId: note.id });
    await prisma.profile.update({ where: { id: ada.id }, data: { notifyMealRating: true, notifyViaPush: false } });
    await run({ notificationId: note.id });
    await prisma.profile.update({ where: { id: ada.id }, data: { notifyViaPush: true } });

    delete process.env.APNS_PRIVATE_KEY;
    await run({ notificationId: note.id });

    process.env.APNS_PRIVATE_KEY = pem;
    await prisma.notification.update({ where: { id: note.id }, data: { readAt: new Date() } });
    await run({ notificationId: note.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects bad job data", async () => {
    await expect(run({ notificationId: "nope" })).rejects.toThrow();
  });
});

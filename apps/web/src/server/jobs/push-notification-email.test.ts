import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma, type NotificationKind } from "@nom-nom/db";
import { makeUser } from "@/server/test/helpers";
import { run, wantsEmail } from "./push-notification";
import { notificationEmail } from "./push/notification-email";
import { sendAll } from "./push/apns";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));
vi.mock("./push/apns", async (original) => ({ ...(await original<typeof import("./push/apns")>()), sendAll: vi.fn() }));

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ data: { id: "email-1" }, error: null });
  vi.mocked(sendAll).mockReset();
  process.env.RESEND_API_KEY = "re_test";
});
afterEach(() => {
  process.env.RESEND_API_KEY = "";
});

async function setUp(kind: NotificationKind = "rating_received", emailOn = true) {
  const ada = await makeUser("Ada");
  await prisma.profile.update({ where: { id: ada.id }, data: { notifyViaEmail: emailOn } });
  const note = await prisma.notification.create({
    data: { userId: ada.id, kind, title: "New rating", body: "<Bob> rated Soup & bread." },
  });
  return { ada, note };
}

describe("notification email", () => {
  it("keeps the old subject, escapes the text and links into the app", () => {
    const mealId = crypto.randomUUID();
    const message = notificationEmail({ title: "New <rating>", body: `Bob "rated" Soup & bread.`, mealId, partyId: null });
    expect(message.subject).toBe("New <rating> · Nom Nom");
    expect(message.html).toContain("New &lt;rating&gt;");
    expect(message.html).toContain("Bob &quot;rated&quot; Soup &amp; bread.");
    expect(message.html).not.toContain("<rating>");
    expect(message.html).toContain(`https://www.nomnom.casa/invite?meal_id=${mealId}`);
    expect(notificationEmail({ title: "t", body: "b", mealId: null, partyId: null }).html).toContain(`href="https://www.nomnom.casa"`);
  });

  it("is wanted only for kinds no invite email covers, with email and the event's switch on", () => {
    const prefs = {
      notifyMealInvite: true,
      notifyMealRating: true,
      notifyPartyInvite: true,
      notifyPartyActivity: true,
      notifyRecipeLike: true,
      notifyViaPush: false,
      notifyViaEmail: true,
    };
    for (const kind of ["rating_received", "party_joined", "party_followed", "recipe_liked"] as const) expect(wantsEmail(kind, prefs)).toBe(true);
    expect(wantsEmail("rating_request", prefs)).toBe(false);
    expect(wantsEmail("party_invite", prefs)).toBe(false);
    expect(wantsEmail("party_joined", { ...prefs, notifyPartyActivity: false })).toBe(false);
    expect(wantsEmail("recipe_liked", { ...prefs, notifyViaEmail: false })).toBe(false);
  });
});

describe("push-notification job, email half", () => {
  it("emails the user once per notification, push or not", async () => {
    const { ada, note } = await setUp();
    await prisma.profile.update({ where: { id: ada.id }, data: { notifyViaPush: false } });
    await run({ notificationId: note.id });

    expect(send).toHaveBeenCalledTimes(1);
    const [message, options] = send.mock.calls[0];
    expect(message).toMatchObject({
      from: "Nom Nom <notifications@mail.nomnom.casa>",
      replyTo: "app@nomnom.casa",
      to: ada.email,
      subject: "New rating · Nom Nom",
    });
    expect(message.html).toContain("&lt;Bob&gt; rated Soup &amp; bread.");
    expect(options).toEqual({ idempotencyKey: `notification/${note.id}` });
  });

  it("sends nothing with email off, the event off, or an invite kind", async () => {
    const off = await setUp("rating_received", false);
    await run({ notificationId: off.note.id });
    const eventOff = await setUp("party_joined");
    await prisma.profile.update({ where: { id: eventOff.ada.id }, data: { notifyPartyActivity: false } });
    await run({ notificationId: eventOff.note.id });
    const invite = await setUp("party_invite");
    await run({ notificationId: invite.note.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("retries on an outage but not on a rejected address, and logs without a key", async () => {
    const { note } = await setUp("recipe_liked");
    send.mockResolvedValueOnce({ data: null, error: { message: "down", statusCode: 503, name: "application_error" } });
    await expect(run({ notificationId: note.id })).rejects.toThrow(/down/);
    send.mockResolvedValueOnce({ data: null, error: { message: "bad address", statusCode: 422, name: "validation_error" } });
    await expect(run({ notificationId: note.id })).resolves.toBeUndefined();

    send.mockClear();
    process.env.RESEND_API_KEY = "";
    await run({ notificationId: note.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("still pushes when the email fails, then throws for a retry", async () => {
    const { ada, note } = await setUp();
    await prisma.deviceToken.create({ data: { userId: ada.id, apnsToken: crypto.randomUUID().replace(/-/g, "") } });
    const { generateKeyPairSync } = await import("node:crypto");
    process.env.APNS_KEY_ID = "KEY123";
    process.env.APNS_TEAM_ID = "TEAM456";
    process.env.APNS_PRIVATE_KEY = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    vi.mocked(sendAll).mockResolvedValue([{ status: 200 }]);
    send.mockResolvedValueOnce({ data: null, error: { message: "down", statusCode: 500, name: "application_error" } });
    try {
      await expect(run({ notificationId: note.id })).rejects.toThrow(/down/);
      expect(sendAll).toHaveBeenCalledTimes(1);
    } finally {
      for (const name of ["APNS_KEY_ID", "APNS_TEAM_ID", "APNS_PRIVATE_KEY"]) delete process.env[name];
    }
  });
});

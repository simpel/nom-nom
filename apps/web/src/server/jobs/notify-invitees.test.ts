import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser, unique } from "@/server/test/helpers";
import { mealInviteEmail } from "./meal-invite-email-template";
import { run } from "./notify-invitees";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ data: { id: "email-1" }, error: null });
  process.env.RESEND_API_KEY = "re_test";
});
afterEach(() => {
  process.env.RESEND_API_KEY = "";
});

async function setUp() {
  const ada = await makeUser("Ada");
  await prisma.profile.update({ where: { id: ada.id }, data: { firstName: "Ada", lastName: "<Lovelace>" } });
  const name = unique("Soup & <b>bread</b>");
  const recipe = await prisma.recipe.create({ data: { name, normalizedName: name.toLowerCase(), ownerId: ada.id } });
  const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
  return { ada, meal, recipeName: name };
}

const sentTo = () => send.mock.calls.map(([message]) => message.to);

describe("meal invite email", () => {
  it("escapes names in the HTML", () => {
    const message = mealInviteEmail({
      inviterName: "<b>Ada</b>",
      recipeName: `Soup "&" <script>`,
      inviteeEmail: "x@example.com",
      isExistingUser: false,
      actionUrl: "https://www.nomnom.casa/invite?meal_id=1",
    });
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;b&gt;Ada&lt;/b&gt;");
    expect(message.html).toContain("Soup &quot;&amp;&quot; &lt;script&gt;");
    expect(message.subject).toBe(`<b>Ada</b> invited you to rate Soup "&" <script> on Nom Nom`);
  });
});

describe("notify-invitees job", () => {
  it("always emails an address without an account, once per invite", async () => {
    const { ada, meal, recipeName } = await setUp();
    const email = `${unique("new")}@example.com`;
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeEmail: email } });

    await run({ mealId: meal.id, mealInviteId: invite.id });

    expect(send).toHaveBeenCalledTimes(1);
    const [message, options] = send.mock.calls[0];
    expect(message).toMatchObject({ to: email, subject: `Ada <Lovelace> invited you to rate ${recipeName} on Nom Nom` });
    expect(message.html).toContain(`https://www.nomnom.casa/invite?meal_id=${meal.id}`);
    expect(message.html).toContain("Ada &lt;Lovelace&gt;");
    expect(options).toEqual({ idempotencyKey: `meal-invite/${invite.id}` });
  });

  it("emails an account holder only with email and meal invites on", async () => {
    const { ada, meal } = await setUp();
    const bob = await makeUser("Bob");
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bob.id } });
    const job = { mealId: meal.id, mealInviteId: invite.id };

    await run(job); // notify_via_email is off by default
    await prisma.profile.update({ where: { id: bob.id }, data: { notifyViaEmail: true, notifyMealInvite: false } });
    await run(job);
    expect(send).not.toHaveBeenCalled();

    await prisma.profile.update({ where: { id: bob.id }, data: { notifyMealInvite: true } });
    await run(job);
    expect(sentTo()).toEqual([bob.email]);
  });

  it("applies the settings of an account made after an address-only invite", async () => {
    const { ada, meal } = await setUp();
    const bob = await makeUser("Bob");
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeEmail: bob.email } });
    await run({ mealId: meal.id, mealInviteId: invite.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("skips a missing, answered or mismatched invite", async () => {
    const { ada, meal } = await setUp();
    await run({ mealId: meal.id, mealInviteId: crypto.randomUUID() });
    const invite = await prisma.mealInvite.create({
      data: { mealId: meal.id, inviterId: ada.id, inviteeEmail: `${unique("x")}@example.com`, status: "declined" },
    });
    await run({ mealId: meal.id, mealInviteId: invite.id });
    await prisma.mealInvite.update({ where: { id: invite.id }, data: { status: "pending" } });
    await run({ mealId: crypto.randomUUID(), mealInviteId: invite.id });
    expect(send).not.toHaveBeenCalled();
  });

  it("retries on outages but not on a rejected address, and logs without a key", async () => {
    const { ada, meal } = await setUp();
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeEmail: `${unique("y")}@example.com` } });
    const job = { mealId: meal.id, mealInviteId: invite.id };

    send.mockResolvedValueOnce({ data: null, error: { message: "down", statusCode: 503, name: "application_error" } });
    await expect(run(job)).rejects.toThrow(/down/);
    send.mockResolvedValueOnce({ data: null, error: { message: "bad address", statusCode: 422, name: "validation_error" } });
    await expect(run(job)).resolves.toBeUndefined();

    send.mockClear();
    process.env.RESEND_API_KEY = "";
    await run(job);
    expect(send).not.toHaveBeenCalled();
  });
});

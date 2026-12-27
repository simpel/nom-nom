import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { auth } from "./auth";
import { deleteAccount } from "@/server/account/delete-account";

// Sign-in flows end to end through Better Auth's HTTP handler, the way the
// iOS app and the web admin call it, against the real database.

const run = randomUUID().slice(0, 8);
const email = (name: string) => `${name}-${run}@test.nomnom`;
const created: string[] = [];

/** Codes are logged instead of emailed when RESEND_API_KEY is empty. */
const sentCodes = new Map<string, string>();
beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation((line: unknown) => {
    const match = String(line).match(/sign-in code for (\S+): (\d{6})/);
    if (match) sentCodes.set(match[1], match[2]);
  });
});

afterAll(async () => {
  // Shared rows outlive their owner on purpose, so remove this run's directly.
  await prisma.recipe.deleteMany({ where: { normalizedName: { endsWith: `-${run}` } } });
  await prisma.party.deleteMany({ where: { name: { in: ["Table", "Shared", "Alone"] }, inviteCode: { contains: run.slice(0, 7).toUpperCase() } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: "@test.nomnom" }, id: { in: created } } });
  await prisma.$disconnect();
});

async function call(path: string, init: { body?: unknown; token?: string; method?: string } = {}) {
  const response = await auth.handler(
    new Request(`http://localhost:3060/api/auth${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      // No Origin header: a native app's request.
      headers: {
        "content-type": "application/json",
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    }),
  );
  const text = await response.text();
  return { status: response.status, headers: response.headers, json: text ? JSON.parse(text) : null };
}

/** Email code sign-in, returning the bearer token and user id. */
async function signIn(address: string, code?: string) {
  const sent = await call("/email-otp/send-verification-otp", { body: { email: address, type: "sign-in" } });
  expect(sent.status).toBe(200);
  const otp = code ?? sentCodes.get(address);
  expect(otp).toBeDefined();
  const result = await call("/sign-in/email-otp", { body: { email: address, otp } });
  expect(result.status).toBe(200);
  const token = result.headers.get("set-auth-token");
  expect(token).toBeTruthy();
  created.push(result.json.user.id);
  return { token: token!, userId: result.json.user.id as string };
}

describe("email code sign-in", () => {
  it("creates the user and their profile, and the bearer token opens the session", async () => {
    const { token, userId } = await signIn(email("ada.lovelace"));

    const profile = await prisma.profile.findUnique({ where: { id: userId } });
    expect(profile?.displayName).toBe(`ada.lovelace-${run}`);

    const session = await call("/get-session", { token });
    expect(session.json.user.id).toBe(userId);
    expect(session.json.user.role).toBe("user");
  });

  it("rejects a wrong code", async () => {
    const address = email("wrong");
    await call("/email-otp/send-verification-otp", { body: { email: address, type: "sign-in" } });
    const result = await call("/sign-in/email-otp", { body: { email: address, otp: "000000" } });
    expect(result.status).toBe(400);
    expect(await prisma.user.count({ where: { email: address } })).toBe(0);
  });

  it("claims meal and party invites sent to the email before sign-up", async () => {
    const host = await signIn(email("host"));
    const guest = email("guest");
    const recipe = await prisma.recipe.create({
      data: { id: randomUUID(), ownerId: host.userId, name: "Soup", normalizedName: `soup-${run}` },
    });
    const meal = await prisma.meal.create({
      data: { id: randomUUID(), recipeId: recipe.id, createdBy: host.userId },
    });
    const party = await prisma.party.create({
      data: { id: randomUUID(), name: "Table", inviteCode: `T${run}`.slice(0, 8).toUpperCase(), createdBy: host.userId },
    });
    await prisma.mealInvite.create({ data: { id: randomUUID(), mealId: meal.id, inviterId: host.userId, inviteeEmail: guest } });
    await prisma.partyInvite.create({ data: { id: randomUUID(), partyId: party.id, inviterId: host.userId, inviteeEmail: guest } });

    const { userId } = await signIn(guest);

    expect(await prisma.mealInvite.count({ where: { mealId: meal.id, inviteeId: userId } })).toBe(1);
    expect(await prisma.partyInvite.count({ where: { partyId: party.id, inviteeId: userId } })).toBe(1);
    // They land in the inbox like an invite to an existing account would.
    const inbox = await prisma.notification.findMany({ where: { userId }, orderBy: { kind: "asc" } });
    expect(inbox.map((n) => n.kind)).toEqual(["rating_request", "party_invite"]);
    expect(inbox[1].body).toBe(`host-${run} invited you to join Table.`);
  });
});

describe("roles", () => {
  it("promotes an ADMIN_EMAILS address to admin when they sign in", async () => {
    // A fixed address (it is in ADMIN_EMAILS), so remove a leftover first.
    await prisma.user.deleteMany({ where: { email: "admin@test.nomnom" } });
    const { token } = await signIn("admin@test.nomnom");
    const session = await call("/get-session", { token });
    expect(session.json.user.role).toBe("admin");
  });

  it("signs the reviewer in with the fixed code, as a normal user", async () => {
    await prisma.user.deleteMany({ where: { email: "reviewer@test.nomnom" } });
    const { token } = await signIn("reviewer@test.nomnom", "246810");
    expect(sentCodes.has("reviewer@test.nomnom")).toBe(false);
    const session = await call("/get-session", { token });
    expect(session.json.user.role).toBe("user");
  });
});

describe("deleting an account", () => {
  it("hands parties to the next member and keeps shared meals without an owner", async () => {
    const owner = await signIn(email("owner"));
    const member = await signIn(email("member"));
    const recipe = await prisma.recipe.create({
      data: { id: randomUUID(), ownerId: owner.userId, name: "Stew", normalizedName: `stew-${run}` },
    });
    const meal = await prisma.meal.create({ data: { id: randomUUID(), recipeId: recipe.id, createdBy: owner.userId } });
    await prisma.mealRating.create({ data: { id: randomUUID(), mealId: meal.id, raterId: owner.userId, reaction: 4 } });
    const shared = await prisma.party.create({
      data: { id: randomUUID(), name: "Shared", inviteCode: `S${run}`.slice(0, 8).toUpperCase(), createdBy: owner.userId },
    });
    const alone = await prisma.party.create({
      data: { id: randomUUID(), name: "Alone", inviteCode: `A${run}`.slice(0, 8).toUpperCase(), createdBy: owner.userId },
    });
    await prisma.partyMember.createMany({
      data: [
        { id: randomUUID(), partyId: shared.id, userId: owner.userId },
        { id: randomUUID(), partyId: shared.id, userId: member.userId },
        { id: randomUUID(), partyId: alone.id, userId: owner.userId },
      ],
    });

    // Better Auth's own route is off: it would skip the photo cleanup.
    expect((await call("/delete-user", { body: {}, token: owner.token })).status).not.toBe(200);
    await deleteAccount(owner.userId);

    expect(await prisma.user.count({ where: { id: owner.userId } })).toBe(0);
    expect(await prisma.profile.count({ where: { id: owner.userId } })).toBe(0);
    expect((await prisma.party.findUnique({ where: { id: shared.id } }))?.createdBy).toBe(member.userId);
    expect(await prisma.party.count({ where: { id: alone.id } })).toBe(0);
    expect((await prisma.recipe.findUnique({ where: { id: recipe.id } }))?.ownerId).toBeNull();
    expect((await prisma.meal.findUnique({ where: { id: meal.id } }))?.createdBy).toBeNull();
    expect(await prisma.mealRating.count({ where: { mealId: meal.id, raterId: null } })).toBe(1);
  });
});

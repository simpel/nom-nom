import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { enqueued } from "@/server/api/jobs";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf, notesOf, partyWith, serve } from "@/server/meals/fixtures";
import { POST } from "./route";
import { DELETE, PATCH } from "./[id]/route";
import { POST as REMIND } from "./[id]/remind/route";

const dayAgo = () => new Date(Date.now() - 25 * 60 * 60 * 1000);

describe("POST /api/v1/meal-invites", () => {
  it("asks an account to rate: rating_request in their inbox and the email queued", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const res = await call(POST, { as: ada, body: { meal_id: meal.id, invitee_id: bea.id, inviter_id: bea.id, status: "accepted" } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ meal_id: meal.id, inviter_id: ada.id, invitee_id: bea.id, status: "pending" });
    const notes = await notesOf(bea.id, meal.id);
    expect(notes.map((n) => [n.kind, n.title, n.body])).toEqual([["rating_request", "How was it?", "Tacos is waiting for your rating."]]);
    expect(enqueued).toContainEqual({ name: "notify-invitees", data: { mealId: meal.id, mealInviteId: res.json.id } });

    const dup = await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: bea.email.toUpperCase() } });
    expect(dup.status).toBe(409);
  });

  it("links an email to its account, and keeps an unknown one for when they sign up", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const linked = await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: `  ${bea.email.toUpperCase()} ` } });
    // Linked in the database; the inviter's copy hides the match (invite-privacy).
    expect(linked.json).toMatchObject({ invitee_id: null, invitee_email: bea.email });
    expect((await prisma.mealInvite.findUniqueOrThrow({ where: { id: linked.json.id } })).inviteeId).toBe(bea.id);
    expect(await notesOf(bea.id, meal.id)).toHaveLength(1);

    const email = `nobody-${meal.id}@example.com`;
    const open = await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: email } });
    expect(open.json).toMatchObject({ invitee_id: null, invitee_email: email });
    expect((await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: email } })).status).toBe(409);
  });

  it("lets anyone sharing the meal's party ask, not guests or outsiders", async () => {
    const [ada, bea, fay, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Fay"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);
    expect((await call(POST, { as: bea, body: { meal_id: meal.id, invitee_id: fay.id } })).status).toBe(200);
    // Fay is now an invitee: she can see the meal but not ask others.
    expect((await call(POST, { as: fay, body: { meal_id: meal.id, invitee_id: eve.id } })).status).toBe(403);
    expect((await call(POST, { as: eve, body: { meal_id: meal.id, invitee_id: fay.id } })).status).toBe(404);
  });

  it("rejects yourself and bad bodies", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    expect((await call(POST, { as: ada, body: { meal_id: meal.id, invitee_id: ada.id } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: ada.email } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { meal_id: meal.id, invitee_email: "not-an-email" } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { meal_id: meal.id } })).status).toBe(400);
    expect((await call(POST, { as: ada, body: { meal_id: meal.id, invitee_id: bea.id, invitee_email: bea.email } })).status).toBe(400);
  });
});

describe("PATCH and DELETE /api/v1/meal-invites/:id", () => {
  it("lets the invitee answer and the inviter withdraw", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bea.id } });
    const params = { id: invite.id };

    expect((await call(PATCH, { as: ada, params, method: "PATCH", body: { status: "accepted" } })).status).toBe(403);
    expect((await call(PATCH, { as: eve, params, method: "PATCH", body: { status: "accepted" } })).status).toBe(404);
    expect((await call(PATCH, { as: bea, params, method: "PATCH", body: { status: "maybe" } })).status).toBe(400);
    const declined = await call(PATCH, { as: bea, params, method: "PATCH", body: { status: "declined" } });
    expect(declined.json).toMatchObject({ status: "declined" });
    expect(declined.json.responded_at).toBeTruthy();

    expect((await call(DELETE, { as: bea, params, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: eve, params, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: ada, params, method: "DELETE" })).status).toBe(204);
  });
});

describe("POST /api/v1/meal-invites/:id/remind", () => {
  it("allows one reminder a day while the invitee hasn't rated", async () => {
    const [ada, bea, cat, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Cat"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, cat]);
    await serve(meal.id, party.id);
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bea.id } });
    const params = { id: invite.id };

    const early = await call(REMIND, { as: ada, params });
    expect(early.status).toBe(429);
    expect(early.json.code).toBe("reminded_too_recently");
    expect(early.json.next_reminder_at).toBeTruthy();

    await prisma.mealInvite.update({ where: { id: invite.id }, data: { createdAt: dayAgo() } });
    expect((await call(REMIND, { as: eve, params })).status).toBe(404);
    expect((await call(REMIND, { as: bea, params })).status).toBe(403);
    // Cat shares the meal's party, so may remind too.
    const ok = await call(REMIND, { as: cat, params });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ remind_count: 1 });
    expect(ok.json.reminded_at).toBeTruthy();
    const notes = await notesOf(bea.id, meal.id);
    expect(notes.at(-1)).toMatchObject({ kind: "rating_request", title: "Still waiting on you" });
    expect((await call(REMIND, { as: ada, params })).status).toBe(429);

    await prisma.mealInvite.update({ where: { id: invite.id }, data: { remindedAt: dayAgo() } });
    await prisma.mealRating.create({ data: { mealId: meal.id, raterId: bea.id, reaction: 3 } });
    expect((await call(REMIND, { as: ada, params })).json.code).toBe("already_rated");
  });

  it("has nothing to remind for an unclaimed email or an answered invite", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const open = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeEmail: `x-${meal.id}@example.com`, createdAt: dayAgo() } });
    const done = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bea.id, status: "declined", createdAt: dayAgo() } });
    for (const id of [open.id, done.id]) {
      const res = await call(REMIND, { as: ada, params: { id } });
      expect(res.status).toBe(400);
      expect(res.json.code).toBe("nothing_to_remind");
    }
    expect((await call(REMIND, { as: ada, params: { id: "nope" } })).status).toBe(404);
  });
});

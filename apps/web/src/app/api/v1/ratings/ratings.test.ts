import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf, notesOf, partyWith, serve } from "@/server/meals/fixtures";
import { PUT } from "./route";
import { DELETE, PATCH } from "./[id]/route";

describe("PUT /api/v1/ratings", () => {
  it("scores a party member's rating server-side and tells the cook", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);

    const res = await call(PUT, {
      as: bea,
      method: "PUT",
      body: { meal_id: meal.id, reaction: 4, tags: ["tasty", "comforting"], plate: 3, again: 2, note: "More lemon next time", score: 0.1, rater_id: ada.id },
    });
    expect(res.status).toBe(200);
    expect(res.json.rating).toMatchObject({ rater_id: bea.id, eater_id: null, tags: ["tasty", "comforting"], plate: 3, note: "More lemon next time" });
    // Great + seconds + soon + two good tags scores 90.
    expect(res.json.rating.score).toBe(0.9);
    const notes = await notesOf(ada.id, meal.id);
    expect(notes.map((n) => [n.kind, n.body])).toEqual([["rating_received", `Bea rated Tacos.`]]);

    // Saving again replaces the row (a cleared answer clears its column).
    const again = await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id, reaction: 4 } });
    expect(again.json.rating.id).toBe(res.json.rating.id);
    expect(again.json.rating).toMatchObject({ plate: null, again: null, note: null, tags: [], score: 0.8 });
    // Same verdict: no second notification.
    expect(await notesOf(ada.id, meal.id)).toHaveLength(1);
  });

  it("runs the score rules: Great with problems 70, Bad floors at 15, Can't eat is 0", async () => {
    const ada = await makeUser("Ada");
    const meal = await mealOf(ada);
    const res = await call(PUT, { as: ada, method: "PUT", body: { meal_id: meal.id, reaction: 4, tags: ["dry", "overcooked"], plate: 0, again: 0 } });
    expect(res.json.rating.score).toBe(0.7);
    // The cook rating their own meal hears nothing.
    expect(await notesOf(ada.id, meal.id)).toHaveLength(0);

    const id = res.json.rating.id;
    const bad = await call(PATCH, { as: ada, params: { id }, method: "PATCH", body: { reaction: 1, tags: ["bland"] } });
    expect(bad.json.rating).toMatchObject({ score: 0.15, plate: 0, again: 0 });
    const cant = await call(PATCH, { as: ada, params: { id }, method: "PATCH", body: { reaction: -1, tags: ["allergy"], plate: 3, again: 2 } });
    expect(cant.json.rating.score).toBe(0);
  });

  it("accepts the rater's invite", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const invite = await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bea.id } });
    const res = await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id, reaction: 2 } });
    expect(res.status).toBe(200);
    expect(res.json.invite).toMatchObject({ id: invite.id, status: "accepted" });
    expect(res.json.invite.responded_at).toBeTruthy();
  });

  it("keeps out outsiders, public-party followers, unknown tags and bad bodies", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    expect((await call(PUT, { as: eve, method: "PUT", body: { meal_id: meal.id, reaction: 0 } })).status).toBe(404);

    const party = await partyWith([ada, bea], true);
    await serve(meal.id, party.id);
    // Eve can read the meal through the public party, but can't rate it.
    expect((await call(PUT, { as: eve, method: "PUT", body: { meal_id: meal.id, reaction: 5 } })).status).toBe(403);
    expect((await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id, reaction: 3, tags: ["delicious"] } })).status).toBe(400);
    expect((await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id, reaction: 7 } })).status).toBe(400);
    expect((await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id } })).status).toBe(400);
    expect(await prisma.mealRating.count({ where: { mealId: meal.id } })).toBe(0);
  });
});

describe("PATCH and DELETE /api/v1/ratings/:id", () => {
  it("only ever touch the caller's own row", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const party = await partyWith([ada, bea]);
    await serve(meal.id, party.id);
    const { json } = await call(PUT, { as: bea, method: "PUT", body: { meal_id: meal.id, reaction: 4 } });
    const id = json.rating.id;

    // The cook cannot change another member's rating.
    expect((await call(PATCH, { as: ada, params: { id }, method: "PATCH", body: { reaction: -1 } })).status).toBe(403);
    expect((await call(PATCH, { as: eve, params: { id }, method: "PATCH", body: { reaction: -1 } })).status).toBe(404);
    expect((await call(PATCH, { as: bea, params: { id }, method: "PATCH", body: { plate: 8 } })).status).toBe(400);
    expect((await call(DELETE, { as: ada, params: { id }, method: "DELETE" })).status).toBe(403);

    const changed = await call(PATCH, { as: bea, params: { id }, method: "PATCH", body: { reaction: 5 } });
    expect(changed.json.rating.score).toBe(1);
    // A changed verdict tells the cook again.
    expect(await notesOf(ada.id, meal.id)).toHaveLength(2);

    expect((await call(DELETE, { as: bea, params: { id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.mealRating.findUnique({ where: { id } })).toBeNull();
  });
});

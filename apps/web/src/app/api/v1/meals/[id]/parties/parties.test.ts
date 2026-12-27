import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf, partyWith, serve } from "@/server/meals/fixtures";
import { PUT } from "./route";
import { DELETE } from "./[partyId]/route";

describe("PUT /api/v1/meals/:id/parties", () => {
  it("lets the cook serve a meal to their parties and take it off again", async () => {
    const [ada, bea] = await Promise.all([makeUser("Ada"), makeUser("Bea")]);
    const meal = await mealOf(ada);
    const p1 = await partyWith([ada, bea]);
    const p2 = await partyWith([ada]);
    const stamp = (await prisma.party.findUniqueOrThrow({ where: { id: p1.id } })).updatedAt;

    const res = await call(PUT, { as: ada, params: { id: meal.id }, method: "PUT", body: { party_ids: [p1.id, p2.id] } });
    expect(res.status).toBe(200);
    expect(res.json.map((r: { party_id: string }) => r.party_id).sort()).toEqual([p1.id, p2.id].sort());
    expect((await prisma.party.findUniqueOrThrow({ where: { id: p1.id } })).updatedAt.getTime()).toBeGreaterThan(stamp.getTime());

    const again = await call(PUT, { as: ada, params: { id: meal.id }, method: "PUT", body: { party_ids: [p2.id] } });
    expect(again.json.map((r: { party_id: string }) => r.party_id)).toEqual([p2.id]);
  });

  it("refuses parties the cook isn't in, non-cooks, outsiders and bad bodies", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const mine = await partyWith([ada, bea]);
    const theirs = await partyWith([eve]);
    await serve(meal.id, mine.id);
    expect((await call(PUT, { as: ada, params: { id: meal.id }, method: "PUT", body: { party_ids: [mine.id, theirs.id] } })).status).toBe(403);
    expect(await prisma.mealParty.count({ where: { mealId: meal.id } })).toBe(1);
    expect((await call(PUT, { as: bea, params: { id: meal.id }, method: "PUT", body: { party_ids: [] } })).status).toBe(403);
    expect((await call(PUT, { as: eve, params: { id: meal.id }, method: "PUT", body: { party_ids: [] } })).status).toBe(404);
    expect((await call(PUT, { as: ada, params: { id: meal.id }, method: "PUT", body: { party_ids: ["x"] } })).status).toBe(400);
  });
});

describe("DELETE /api/v1/meals/:id/parties/:partyId", () => {
  it("lets a member of the party or the cook take the meal off it", async () => {
    const [ada, bea, cat, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Cat"), makeUser("Eve")]);
    const meal = await mealOf(ada);
    const p1 = await partyWith([ada, bea]);
    const p2 = await partyWith([ada, cat]);
    await serve(meal.id, p1.id);
    await serve(meal.id, p2.id);

    // Cat can see the meal (through p2) but isn't in p1.
    expect((await call(DELETE, { as: cat, params: { id: meal.id, partyId: p1.id }, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: eve, params: { id: meal.id, partyId: p1.id }, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: bea, params: { id: meal.id, partyId: p1.id }, method: "DELETE" })).status).toBe(204);
    expect((await call(DELETE, { as: bea, params: { id: meal.id, partyId: p1.id }, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: ada, params: { id: meal.id, partyId: p2.id }, method: "DELETE" })).status).toBe(204);
  });
});

import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf } from "@/server/meals/fixtures";
import { GET, POST } from "./route";
import { DELETE, PATCH } from "./[id]/route";
import { PUT as ORDER } from "./order/route";

describe("/api/v1/eaters", () => {
  it("adds eaters to the caller's table, in order, never to someone else's", async () => {
    const [ada, eve] = await Promise.all([makeUser("Ada"), makeUser("Eve")]);
    const kid = await call(POST, { as: ada, body: { name: "  Kid ", owner_id: eve.id } });
    expect(kid.status).toBe(200);
    expect(kid.json).toMatchObject({ owner_id: ada.id, name: "Kid", sort_index: 0, is_active: true });
    const baby = await call(POST, { as: ada, body: { name: "Baby" } });
    expect(baby.json.sort_index).toBe(1);
    expect((await call(POST, { as: ada, body: { name: "   " } })).status).toBe(400);
    expect((await call(POST, { as: null, body: { name: "x" } })).status).toBe(401);

    const list = await call(GET, { as: ada });
    expect(list.json.map((e: { name: string }) => e.name)).toEqual(["Kid", "Baby"]);
    expect((await call(GET, { as: eve })).json).toEqual([]);
  });

  it("shows the cook's eaters to people they invited to a meal, read-only", async () => {
    const [ada, bea, eve] = await Promise.all([makeUser("Ada"), makeUser("Bea"), makeUser("Eve")]);
    const kid = await prisma.eater.create({ data: { ownerId: ada.id, name: "Kid" } });
    const meal = await mealOf(ada);
    await prisma.mealInvite.create({ data: { mealId: meal.id, inviterId: ada.id, inviteeId: bea.id } });

    expect((await call(GET, { as: bea })).json.map((e: { id: string }) => e.id)).toEqual([kid.id]);
    expect((await call(PATCH, { as: bea, params: { id: kid.id }, method: "PATCH", body: { name: "Mine" } })).status).toBe(403);
    expect((await call(PATCH, { as: eve, params: { id: kid.id }, method: "PATCH", body: { name: "Mine" } })).status).toBe(404);
    expect((await call(DELETE, { as: bea, params: { id: kid.id }, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: eve, params: { id: kid.id }, method: "DELETE" })).status).toBe(404);
  });

  it("lets the owner rename, deactivate, reorder and delete", async () => {
    const [ada, eve] = await Promise.all([makeUser("Ada"), makeUser("Eve")]);
    const a = await prisma.eater.create({ data: { ownerId: ada.id, name: "A", sortIndex: 0 } });
    const b = await prisma.eater.create({ data: { ownerId: ada.id, name: "B", sortIndex: 1 } });
    const theirs = await prisma.eater.create({ data: { ownerId: eve.id, name: "C" } });

    const off = await call(PATCH, { as: ada, params: { id: a.id }, method: "PATCH", body: { name: "Al", is_active: false, owner_id: eve.id } });
    expect(off.json).toMatchObject({ name: "Al", is_active: false, owner_id: ada.id });
    expect((await call(PATCH, { as: ada, params: { id: a.id }, method: "PATCH", body: { sort_index: -1 } })).status).toBe(400);

    const ordered = await call(ORDER, { as: ada, method: "PUT", body: { ids: [b.id, a.id] } });
    expect(ordered.json.map((e: { id: string; sort_index: number }) => [e.id, e.sort_index])).toEqual([[b.id, 0], [a.id, 1]]);
    expect((await call(ORDER, { as: ada, method: "PUT", body: { ids: [b.id, theirs.id] } })).status).toBe(403);
    expect((await call(ORDER, { as: ada, method: "PUT", body: { ids: [] } })).status).toBe(400);

    const meal = await mealOf(ada);
    await prisma.mealRating.create({ data: { mealId: meal.id, eaterId: b.id, reaction: 4 } });
    expect((await call(DELETE, { as: ada, params: { id: b.id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.mealRating.count({ where: { mealId: meal.id } })).toBe(0);
  });
});

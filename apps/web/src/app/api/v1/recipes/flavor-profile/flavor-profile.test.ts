import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique } from "@/server/test/helpers";
import { GET } from "./route";

describe("GET /api/v1/recipes/flavor-profile", () => {
  it("shows a party to its members and a person to themselves and their table, not to strangers", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ada.id } });
    await prisma.partyMember.createMany({ data: [{ partyId: party.id, userId: ada.id }, { partyId: party.id, userId: bob.id }] });
    const kid = await prisma.eater.create({ data: { ownerId: ada.id, name: "Kid" } });

    expect((await call(GET, { as: ada, query: { scope: "bowl", id: party.id } })).status).toBe(400);
    const own = await call(GET, { as: bob, query: { scope: "party", id: party.id } });
    expect(own.status).toBe(200);
    expect(Array.isArray(own.json)).toBe(true);
    expect((await call(GET, { as: eve, query: { scope: "party", id: party.id } })).status).toBe(404);

    expect((await call(GET, { as: eve, query: { scope: "person", id: eve.id } })).status).toBe(200);
    expect((await call(GET, { as: bob, query: { scope: "person", id: ada.id } })).status).toBe(200);
    expect((await call(GET, { as: bob, query: { scope: "person", id: kid.id } })).status).toBe(200);
    expect((await call(GET, { as: eve, query: { scope: "person", id: ada.id } })).status).toBe(404);
    expect((await call(GET, { as: eve, query: { scope: "person", id: kid.id } })).status).toBe(404);
  });
});

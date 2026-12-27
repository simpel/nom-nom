import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, type TestUser } from "@/server/test/helpers";
import { createParty, photoForm } from "@/server/parties/test-parties";
import { POST as upload } from "../files/route";
import { POST } from "./route";
import { DELETE, GET, PATCH } from "./[id]/route";
import { DELETE as removeMember } from "./[id]/members/[userId]/route";

describe("POST /api/v1/parties", () => {
  it("creates a party with the creator as its first member and an 8-character code", async () => {
    const ada = await makeUser("Ada");
    const res = await call(POST, { as: ada, body: { name: "  Friday Feast ", about: "Tacos", is_public: true } });
    expect(res.status).toBe(200);
    expect(res.json.party).toMatchObject({ name: "Friday Feast", about: "Tacos", is_public: true, created_by: ada.id, photo_path: null });
    expect(res.json.party.invite_code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect(res.json.members.map((m: { user_id: string }) => m.user_id)).toEqual([ada.id]);
  });

  it("rejects a blank name, ignores fields a client may not set, and needs sign-in", async () => {
    const ada = await makeUser("Ada");
    expect((await call(POST, { as: ada, body: { name: "  " } })).status).toBe(400);
    const res = await call(POST, { as: ada, body: { name: "Mine", created_by: crypto.randomUUID(), invite_code: "AAAAAAAA" } });
    expect(res.json.party.created_by).toBe(ada.id);
    expect(res.json.party.invite_code).not.toBe("AAAAAAAA");
    expect((await call(POST, { as: null, body: { name: "x" } })).status).toBe(401);
  });
});

describe("GET /api/v1/parties/:id", () => {
  it("shows members everything, a pending invitee the party, a stranger nothing", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada);
    await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeId: bob.id } });

    const mine = await call(GET, { as: ada, params: { id: party.id } });
    expect(mine.status).toBe(200);
    expect(mine.json.members).toHaveLength(1);
    expect(mine.json.invites).toHaveLength(1);
    expect(mine.json.profiles.find((p: { id: string }) => p.id === bob.id)).not.toHaveProperty("subscription_status");

    const invited = await call(GET, { as: bob, params: { id: party.id } });
    expect(invited.status).toBe(200);
    expect(invited.json.members).toEqual([]); // a private party's members stay hidden until you join
    expect(invited.json.invites).toHaveLength(1);

    expect((await call(GET, { as: eve, params: { id: party.id } })).status).toBe(404);
    expect((await call(GET, { as: eve, params: { id: "not-a-uuid" } })).status).toBe(404);
  });

  it("shows anyone a public party and its members", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    const res = await call(GET, { as: eve, params: { id: party.id } });
    expect(res.status).toBe(200);
    expect(res.json.members).toHaveLength(1);
    expect(res.json.invites).toEqual([]);
  });
});

describe("PATCH /api/v1/parties/:id", () => {
  it("lets a member rename it and set photos uploaded to it, cover first", async () => {
    const ada = await makeUser("Ada");
    const party = await createParty(ada);
    const up = await call(upload, { as: ada, form: photoForm(party.id) });
    expect(up.status).toBe(200);

    const res = await call(PATCH, { as: ada, params: { id: party.id }, method: "PATCH", body: { name: "Taco Night", photo_paths: [up.json.key] } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ name: "Taco Night", photo_paths: [up.json.key], photo_path: up.json.key });
    const cleared = await call(PATCH, { as: ada, params: { id: party.id }, method: "PATCH", body: { photo_paths: [] } });
    expect(cleared.json.photo_path).toBeNull();
  });

  it("refuses photos from elsewhere, bad bodies, non-members (403) and strangers (404)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    const other = await createParty(ada);
    const patch = (as: TestUser, body: unknown) => call(PATCH, { as, params: { id: party.id }, method: "PATCH", body });

    expect((await patch(ada, { photo_paths: [`party-photos/${other.id}/x.jpg`] })).status).toBe(400);
    expect((await patch(ada, { name: "" })).status).toBe(400);
    expect((await patch(ada, { is_public: "yes" })).status).toBe(400);
    expect((await patch(eve, { name: "Mine now" })).status).toBe(403);
    expect((await call(PATCH, { as: eve, params: { id: other.id }, method: "PATCH", body: { name: "x" } })).status).toBe(404);
  });
});

describe("DELETE /api/v1/parties/:id", () => {
  it("lets a member delete it; others cannot", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await createParty(ada);
    expect((await call(DELETE, { as: eve, params: { id: party.id }, method: "DELETE" })).status).toBe(404);
    expect((await call(DELETE, { as: ada, params: { id: party.id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.party.count({ where: { id: party.id } })).toBe(0);
  });
});

describe("DELETE /api/v1/parties/:id/members/:userId", () => {
  it("lets members remove each other and leave; the last one out deletes the party", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    await prisma.partyMember.create({ data: { partyId: party.id, userId: bob.id } });
    const remove = (as: TestUser, userId: string) => call(removeMember, { as, params: { id: party.id, userId }, method: "DELETE" });

    expect((await remove(eve, ada.id)).status).toBe(403); // can see a public party, but isn't in it
    expect((await remove(bob, eve.id)).status).toBe(404); // not a member
    const before = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;

    const kicked = await remove(bob, ada.id);
    expect(kicked).toMatchObject({ status: 200, json: { party_deleted: false } });
    const after = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;
    expect(after.getTime()).toBeGreaterThanOrEqual(before.getTime());

    const left = await remove(bob, bob.id);
    expect(left).toMatchObject({ status: 200, json: { party_deleted: true } });
    expect(await prisma.party.count({ where: { id: party.id } })).toBe(0);
  });
});

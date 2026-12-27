import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { createParty } from "@/server/parties/test-parties";
import { POST } from "./route";

describe("POST /api/v1/party-invites/request", () => {
  it("files a pending invite from a code (any spacing or case) and puts it in the inbox", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const code = party.invite_code.toLowerCase().replace(/(....)/, "$1-");

    const res = await call(POST, { as: bob, body: { code: ` ${code} ` } });
    expect(res).toMatchObject({ status: 200, json: { party_id: party.id } });
    const invites = await prisma.partyInvite.findMany({ where: { partyId: party.id, inviteeId: bob.id } });
    expect(invites).toMatchObject([{ status: "pending", inviterId: ada.id }]);
    const notes = await prisma.notification.findMany({ where: { userId: bob.id, partyId: party.id, kind: "party_invite" } });
    expect(notes).toHaveLength(1);

    // Again: still one pending invite, one notification.
    await call(POST, { as: bob, body: { party_id: party.id } });
    expect(await prisma.partyInvite.count({ where: { partyId: party.id, inviteeId: bob.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: bob.id, partyId: party.id, kind: "party_invite" } })).toBe(1);
  });

  it("replaces a declined invite, and gives members the party back without an invite", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const old = await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeId: bob.id, status: "declined" } });
    const { inviteCode: code } = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });

    await call(POST, { as: bob, body: { code } });
    const now = await prisma.partyInvite.findMany({ where: { partyId: party.id, inviteeId: bob.id } });
    expect(now).toHaveLength(1);
    expect(now[0].id).not.toBe(old.id);
    expect(now[0].status).toBe("pending");

    const mine = await call(POST, { as: ada, body: { code } });
    expect(mine.json.party_id).toBe(party.id);
    expect(await prisma.partyInvite.count({ where: { partyId: party.id, inviteeId: ada.id } })).toBe(0);
  });

  it("404 for an unknown code or party, 400 for a bad body", async () => {
    const bob = await makeUser("Bob");
    expect((await call(POST, { as: bob, body: { code: "ZZZZ-ZZZZ-ZZ" } })).status).toBe(404);
    expect((await call(POST, { as: bob, body: { party_id: crypto.randomUUID() } })).status).toBe(404);
    expect((await call(POST, { as: bob, body: {} })).status).toBe(400);
    expect((await call(POST, { as: bob, body: { code: "ABC", party_id: crypto.randomUUID() } })).status).toBe(400);
    expect((await call(POST, { as: null, body: { code: "ABC" } })).status).toBe(401);
  });
});

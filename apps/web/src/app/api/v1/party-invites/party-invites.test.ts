import { describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, type TestUser } from "@/server/test/helpers";
import { createParty } from "@/server/parties/test-parties";
import { sendPartyInviteEmailLater } from "@/server/parties/invite-email";
import { POST } from "./route";
import { DELETE } from "./[id]/route";
import { POST as accept } from "./[id]/accept/route";
import { POST as decline } from "./[id]/decline/route";
import { POST as resend } from "./[id]/resend/route";

vi.mock("@/server/parties/invite-email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/parties/invite-email")>();
  return { ...actual, sendPartyInviteEmailLater: vi.fn() };
});

const invite = (as: TestUser, body: Record<string, unknown>) => call(POST, { as, body });
const onInvite = (fn: typeof accept, as: TestUser, id: string, method = "POST") => call(fn, { as, params: { id }, method });
const inbox = (userId: string, partyId: string) =>
  prisma.notification.findMany({ where: { userId, partyId, kind: "party_invite" } });

describe("POST /api/v1/party-invites", () => {
  it("invites an address that has an account: links it, notifies them and emails", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);

    const res = await invite(ada, { party_id: party.id, invitee_email: ` ${bob.email.toUpperCase()} ` });
    expect(res.status).toBe(200);
    // Linked in the database; the inviter's copy hides the match (invite-privacy).
    expect(res.json).toMatchObject({ party_id: party.id, inviter_id: ada.id, invitee_id: null, invitee_email: bob.email, status: "pending" });
    expect((await prisma.partyInvite.findUniqueOrThrow({ where: { id: res.json.id } })).inviteeId).toBe(bob.id);
    const notes = await inbox(bob.id, party.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: "Dinner Party Invitation", body: "Ada invited you to join Friday Feast." });
    expect(vi.mocked(sendPartyInviteEmailLater)).toHaveBeenCalledWith(expect.objectContaining({ id: res.json.id }));
  });

  it("invites an address without an account, and a profile by id", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const future = `future-${crypto.randomUUID()}@example.com`;

    const byEmail = await invite(ada, { party_id: party.id, invitee_email: future });
    expect(byEmail.json).toMatchObject({ invitee_id: null, invitee_email: future });
    const byId = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    expect(byId.json).toMatchObject({ invitee_id: bob.id, invitee_email: null });
    expect(await inbox(bob.id, party.id)).toHaveLength(1);
  });

  it("refuses duplicates, members, yourself, bad bodies, non-members and strangers", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    const secret = await createParty(ada);
    await prisma.partyMember.create({ data: { partyId: party.id, userId: bob.id } });

    expect((await invite(ada, { party_id: party.id, invitee_email: "x@example.com" })).status).toBe(200);
    expect((await invite(bob, { party_id: party.id, invitee_email: "x@example.com" })).status).toBe(409);
    expect((await invite(ada, { party_id: party.id, invitee_id: bob.id })).status).toBe(409);
    expect((await invite(ada, { party_id: party.id, invitee_email: ada.email })).status).toBe(400);
    expect((await invite(ada, { party_id: party.id, invitee_id: ada.id })).status).toBe(400);
    expect((await invite(ada, { party_id: party.id, invitee_email: "not-an-email" })).status).toBe(400);
    expect((await invite(ada, { party_id: party.id, invitee_email: "a@b.co", invitee_id: eve.id })).status).toBe(400);
    expect((await invite(ada, { party_id: party.id, invitee_id: crypto.randomUUID() })).status).toBe(400);
    expect((await invite(eve, { party_id: party.id, invitee_email: "y@example.com" })).status).toBe(403);
    expect((await invite(eve, { party_id: secret.id, invitee_email: "y@example.com" })).status).toBe(404);
  });

  it("reopens a declined invite and notifies again", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const first = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    expect((await onInvite(decline, bob, first.json.id)).json.status).toBe("declined");

    const again = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ id: first.json.id, status: "pending", responded_at: null });
    expect(await inbox(bob.id, party.id)).toHaveLength(1); // replaced, not stacked
  });
});

describe("accepting and declining", () => {
  it("accept: joins, drops the follow, tells the creator, touches the party", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const party = await createParty(ada, { is_public: true });
    await prisma.partyFollower.create({ data: { partyId: party.id, userId: bob.id } });
    const { json: inv } = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    const before = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;

    expect((await onInvite(accept, eve, inv.id)).status).toBe(404); // can't see someone else's invite
    expect((await onInvite(accept, ada, inv.id)).status).toBe(403); // the inviter can't accept for them

    const res = await onInvite(accept, bob, inv.id);
    expect(res.status).toBe(200);
    expect(res.json.invite).toMatchObject({ status: "accepted" });
    expect(res.json.invite.responded_at).toBeTruthy();
    expect(res.json.party.id).toBe(party.id);
    expect(res.json.members.map((m: { user_id: string }) => m.user_id).sort()).toEqual([ada.id, bob.id].sort());
    expect(await prisma.partyFollower.count({ where: { partyId: party.id, userId: bob.id } })).toBe(0);
    const joined = await prisma.notification.findMany({ where: { userId: ada.id, partyId: party.id, kind: "party_joined" } });
    expect(joined.map((n) => n.body)).toEqual(["Bob joined Friday Feast."]);
    const after = (await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).updatedAt;
    expect(after.getTime()).toBeGreaterThan(before.getTime());

    expect((await onInvite(accept, bob, inv.id)).status).toBe(200); // twice is fine
    expect(await prisma.notification.count({ where: { userId: ada.id, partyId: party.id, kind: "party_joined" } })).toBe(1);
    expect((await onInvite(decline, bob, inv.id)).status).toBe(409);
  });

  it("decline: only the invitee, and a declined invite can't be accepted", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const { json: inv } = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    expect((await onInvite(decline, ada, inv.id)).status).toBe(403);
    const res = await onInvite(decline, bob, inv.id);
    expect(res.json).toMatchObject({ status: "declined" });
    expect((await onInvite(accept, bob, inv.id)).status).toBe(409);
    expect(await prisma.partyMember.count({ where: { partyId: party.id, userId: bob.id } })).toBe(0);
  });

  it("an invite to an address claimed at sign-in can be accepted by that account", async () => {
    const ada = await makeUser("Ada");
    const party = await createParty(ada);
    const bob = await makeUser("Bob");
    const row = await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeEmail: bob.email } });
    const res = await onInvite(accept, bob, row.id);
    expect(res.status).toBe(200);
    expect(res.json.invite.invitee_id).toBe(bob.id);
  });
});

describe("revoking and resending", () => {
  it("the inviter or a member may revoke or resend; the invitee and strangers may not", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const cat = await makeUser("Cat");
    const eve = await makeUser("Eve");
    const party = await createParty(ada);
    await prisma.partyMember.create({ data: { partyId: party.id, userId: cat.id } });
    const { json: inv } = await invite(ada, { party_id: party.id, invitee_id: bob.id });

    expect((await onInvite(resend, eve, inv.id)).status).toBe(404);
    expect((await onInvite(resend, bob, inv.id)).status).toBe(403);
    const sent = await onInvite(resend, cat, inv.id);
    expect(sent).toMatchObject({ status: 200, json: { sent: false, reason: "opted_out" } }); // email notifications default off

    expect((await onInvite(DELETE, bob, inv.id, "DELETE")).status).toBe(403);
    expect((await onInvite(DELETE, eve, inv.id, "DELETE")).status).toBe(404);
    expect((await onInvite(DELETE, cat, inv.id, "DELETE")).status).toBe(204);
    expect(await prisma.partyInvite.count({ where: { id: inv.id } })).toBe(0);
    expect(await inbox(bob.id, party.id)).toHaveLength(0);
  });

  it("only a pending invite is resent", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await createParty(ada);
    const { json: inv } = await invite(ada, { party_id: party.id, invitee_id: bob.id });
    await onInvite(decline, bob, inv.id);
    expect((await onInvite(resend, ada, inv.id)).status).toBe(409);
  });
});

import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { mealOf, partyWith } from "@/server/meals/fixtures";
import { deleteAccount } from "@/server/account/delete-account";
import { GET as bootstrap } from "./bootstrap/route";
import { POST as inviteToParty } from "./party-invites/route";
import { POST as resend } from "./party-invites/[id]/resend/route";
import { POST as requestInvite } from "./party-invites/request/route";
import { DELETE as removeMember } from "./parties/[id]/members/[userId]/route";
import { POST as inviteToMeal } from "./meal-invites/route";

// Regressions for the access review of phase 3: each was an exploit that worked.

describe("access review regressions", () => {
  it("resending an invite never returns the invitee's account email", async () => {
    const mallory = await makeUser("Mallory");
    const victim = await makeUser("Victim");
    const party = await partyWith([mallory]);
    const invite = await call(inviteToParty, { as: mallory, body: { party_id: party.id, invitee_id: victim.id } });
    const res = await call(resend, { as: mallory, params: { id: invite.json.id } });
    expect(res.status).toBe(200);
    expect(res.json).not.toHaveProperty("email");
    expect(JSON.stringify(res.json)).not.toContain(victim.email);
  });

  it("a private party's id is not enough to get in; its code is", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const party = await partyWith([ada]);
    expect((await call(requestInvite, { as: eve, body: { party_id: party.id } })).status).toBe(404);
    expect(await prisma.partyInvite.count({ where: { partyId: party.id, inviteeId: eve.id } })).toBe(0);

    const code = `K${party.id.replace(/-/g, "").slice(0, 7)}`.toUpperCase();
    await prisma.party.update({ where: { id: party.id }, data: { inviteCode: code } });
    expect((await call(requestInvite, { as: eve, body: { code: code.toLowerCase() } })).status).toBe(200);
  });

  it("a removed member can't walk back in with the party id", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await partyWith([ada, bob]);
    await call(removeMember, { as: ada, params: { id: party.id, userId: bob.id }, method: "DELETE" });
    expect((await call(requestInvite, { as: bob, body: { party_id: party.id } })).status).toBe(404);
  });

  it("inviting an email doesn't reveal whether it has an account", async () => {
    const cook = await makeUser("Cook");
    const victim = await makeUser("Victim");
    const meal = await mealOf(cook);
    const party = await partyWith([cook]);

    const mealInvite = await call(inviteToMeal, { as: cook, body: { meal_id: meal.id, invitee_email: victim.email } });
    const partyInvite = await call(inviteToParty, { as: cook, body: { party_id: party.id, invitee_email: victim.email } });
    expect(mealInvite.json.invitee_id).toBeNull();
    expect(partyInvite.json.invitee_id).toBeNull();

    const cookView = await call(bootstrap, { as: cook });
    expect(cookView.json.invites.find((i: { id: string }) => i.id === mealInvite.json.id).invitee_id).toBeNull();
    expect(cookView.json.profiles.map((p: { id: string }) => p.id)).not.toContain(victim.id);

    // The invitee still gets it: it's linked to their account.
    const victimView = await call(bootstrap, { as: victim });
    expect(victimView.json.invites.find((i: { id: string }) => i.id === mealInvite.json.id).invitee_id).toBe(victim.id);
  });

  it("two last members leaving at once still delete the party", async () => {
    for (let i = 0; i < 5; i++) {
      const ada = await makeUser("Ada");
      const bob = await makeUser("Bob");
      const party = await partyWith([ada, bob]);
      await Promise.all([
        call(removeMember, { as: ada, params: { id: party.id, userId: ada.id }, method: "DELETE" }),
        call(removeMember, { as: bob, params: { id: party.id, userId: bob.id }, method: "DELETE" }),
      ]);
      expect(await prisma.party.count({ where: { id: party.id } })).toBe(0);
    }
  });

  it("deleting an account deletes a joined party they were the last member of", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await partyWith([ada, bob]);
    await call(removeMember, { as: bob, params: { id: party.id, userId: ada.id }, method: "DELETE" });
    const { createdBy } = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(createdBy).not.toBe(bob.id);

    await deleteAccount(bob.id);
    expect(await prisma.party.count({ where: { id: party.id } })).toBe(0);
  });
});

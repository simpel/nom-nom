import { describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { makeUser } from "@/server/test/helpers";
import { partyInviteEmail } from "./invite-email-template";
import { sendPartyInviteEmail } from "./invite-email";

describe("party invite email", () => {
  it("escapes names people typed", () => {
    const message = partyInviteEmail({
      inviterName: "<b>Ada</b>",
      partyName: `Tacos "&" <script>`,
      inviteeEmail: "x@example.com",
      isExistingUser: false,
      actionUrl: "https://www.nomnom.casa/invite?party_id=1",
    });
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&lt;b&gt;Ada&lt;/b&gt;");
    expect(message.html).toContain("Tacos &quot;&amp;&quot; &lt;script&gt;");
    expect(message.subject).toBe(`<b>Ada</b> invited you to join Tacos "&" <script> on Nom Nom`);
  });

  it("logs instead of sending without RESEND_API_KEY, and respects the invitee's settings", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const party = await prisma.party.create({ data: { name: "Feast", inviteCode: crypto.randomUUID().slice(0, 8), createdBy: ada.id } });
    await prisma.partyMember.create({ data: { partyId: party.id, userId: ada.id } });

    const toAddress = await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeEmail: "new@example.com" } });
    const log = vi.mocked(console.log);
    log.mockClear();
    expect(await sendPartyInviteEmail(toAddress)).toEqual({ sent: false, email: "new@example.com", reason: "logged" });
    expect(log.mock.calls.some(([line]) => String(line).includes("party invite email to new@example.com"))).toBe(true);

    const toBob = await prisma.partyInvite.create({ data: { partyId: party.id, inviterId: ada.id, inviteeId: bob.id } });
    expect(await sendPartyInviteEmail(toBob)).toMatchObject({ sent: false, reason: "opted_out" });
    await prisma.profile.update({ where: { id: bob.id }, data: { notifyViaEmail: true } });
    expect(await sendPartyInviteEmail(toBob)).toMatchObject({ sent: false, email: bob.email, reason: "logged" });
    await prisma.profile.update({ where: { id: bob.id }, data: { notifyPartyInvite: false } });
    expect(await sendPartyInviteEmail(toBob)).toMatchObject({ reason: "opted_out" });
  });
});

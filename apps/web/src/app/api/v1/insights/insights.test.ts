import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique } from "@/server/test/helpers";
import { GET as partyInsight } from "./parties/[partyId]/route";
import { GET as profileInsight } from "./profile/route";

const party = (createdBy: string, isPublic = false) =>
  prisma.party.create({ data: { name: "Table", inviteCode: unique("I").slice(0, 10), createdBy, isPublic } });

describe("/api/v1/insights", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(profileInsight, { as: null })).status).toBe(401);
  });

  it("shows a party's insights to members and the creator, hides a private party's from strangers", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");
    const p = await party(ada.id);
    await prisma.partyMember.create({ data: { partyId: p.id, userId: bob.id } });
    const params = { partyId: p.id };

    expect((await call(partyInsight, { as: bob, params })).status).toBe(204);
    await prisma.partyInsight.create({ data: { partyId: p.id, summarySentence: "Likes soup" } });

    const asBob = await call(partyInsight, { as: bob, params });
    expect(asBob.status).toBe(200);
    expect(asBob.json.summary_sentence).toBe("Likes soup");
    expect((await call(partyInsight, { as: ada, params })).status).toBe(200); // creator, not a member
    expect((await call(partyInsight, { as: eve, params })).status).toBe(404);
    expect((await call(partyInsight, { as: eve, params: { partyId: "nope" } })).status).toBe(400);
  });

  it("shows a public party's insights to anyone", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const p = await party(ada.id, true);
    await prisma.partyInsight.create({ data: { partyId: p.id, summarySentence: "Open" } });
    expect((await call(partyInsight, { as: eve, params: { partyId: p.id } })).status).toBe(200);
  });

  it("shows only your own profile insight (profile_insights_select)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    expect((await call(profileInsight, { as: ada })).status).toBe(204);
    await prisma.profileInsight.create({ data: { profileId: ada.id, summarySentence: "Ada's" } });
    expect((await call(profileInsight, { as: ada })).json.summary_sentence).toBe("Ada's");
    expect((await call(profileInsight, { as: eve })).status).toBe(204);
  });
});

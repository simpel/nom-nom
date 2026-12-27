import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { deletePrefix, signedUrl } from "@/server/api/storage";
import { call, makeUser, unique } from "@/server/test/helpers";
import { POST as upload } from "../files/route";
import { GET as bootstrap } from "../bootstrap/route";
import { DELETE } from "./route";

const photoForm = (area: string, ownerId: string) => {
  const f = new FormData();
  f.set("area", area);
  f.set("owner_id", ownerId);
  f.set("file", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], { type: "image/jpeg" }), "a.jpg");
  return f;
};

const objectExists = async (key: string) => (await fetch(await signedUrl(key))).status === 200;

describe("DELETE /api/v1/me", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(DELETE, { as: null, method: "DELETE" })).status).toBe(401);
  });

  it("deletes the account, its photos and solo parties, hands shared parties over, keeps shared rows", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");

    const solo = await prisma.party.create({ data: { name: "Solo", inviteCode: unique("S").slice(0, 10), createdBy: ada.id } });
    const shared = await prisma.party.create({ data: { name: "Shared", inviteCode: unique("H").slice(0, 10), createdBy: ada.id } });
    await prisma.partyMember.createMany({
      data: [
        { partyId: solo.id, userId: ada.id },
        { partyId: shared.id, userId: ada.id },
        { partyId: shared.id, userId: bob.id },
      ],
    });
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    await prisma.deviceToken.create({ data: { userId: ada.id, apnsToken: "ab".repeat(32) } });

    const avatar = (await call(upload, { as: ada, form: photoForm("profile-photos", ada.id) })).json.key as string;
    const soloPhoto = (await call(upload, { as: ada, form: photoForm("party-photos", solo.id) })).json.key as string;
    const sharedPhoto = (await call(upload, { as: ada, form: photoForm("party-photos", shared.id) })).json.key as string;

    expect(await objectExists(avatar)).toBe(true);
    expect(await objectExists(soloPhoto)).toBe(true);

    expect((await call(DELETE, { as: ada, method: "DELETE" })).status).toBe(204);

    expect(await prisma.user.findUnique({ where: { id: ada.id } })).toBeNull();
    expect(await prisma.profile.findUnique({ where: { id: ada.id } })).toBeNull();
    expect(await prisma.deviceToken.count({ where: { userId: ada.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: ada.id } })).toBe(0);
    expect(await prisma.party.findUnique({ where: { id: solo.id } })).toBeNull();
    expect((await prisma.party.findUniqueOrThrow({ where: { id: shared.id } })).createdBy).toBe(bob.id);
    expect((await prisma.recipe.findUniqueOrThrow({ where: { id: recipe.id } })).ownerId).toBeNull();
    expect((await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } })).createdBy).toBeNull();

    expect(await objectExists(avatar)).toBe(false);
    expect(await objectExists(soloPhoto)).toBe(false);
    expect(await objectExists(sharedPhoto)).toBe(true);

    // The token no longer works.
    expect((await call(bootstrap, { as: ada })).status).toBe(401);

    await prisma.meal.delete({ where: { id: meal.id } });
    await prisma.recipe.delete({ where: { id: recipe.id } });
    await deletePrefix("party-photos", shared.id);
  });
});

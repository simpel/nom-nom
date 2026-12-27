import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique } from "@/server/test/helpers";
import { GET } from "./route";

describe("GET /api/v1/bootstrap", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(GET, { as: null })).status).toBe(401);
  });

  it("returns your rows and a shared party's, but not a stranger's private ones", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const eve = await makeUser("Eve");

    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });
    const party = await prisma.party.create({ data: { name: "Table", inviteCode: unique("T").slice(0, 10), createdBy: ada.id } });
    await prisma.partyMember.createMany({ data: [{ partyId: party.id, userId: ada.id }, { partyId: party.id, userId: bob.id }] });
    await prisma.mealParty.create({ data: { mealId: meal.id, partyId: party.id } });
    const secret = await prisma.recipe.create({ data: { ownerId: eve.id, name: "Secret", normalizedName: unique("secret"), isPublic: false } });

    const { status, json } = await call(GET, { as: bob });
    expect(status).toBe(200);
    expect(json.meals.map((m: { id: string }) => m.id)).toContain(meal.id);
    expect(json.recipes.map((r: { id: string }) => r.id)).toContain(recipe.id);
    expect(json.recipes.map((r: { id: string }) => r.id)).not.toContain(secret.id);
    expect(json.parties[0]).toHaveProperty("invite_code");
    const adaProfile = json.profiles.find((p: { id: string }) => p.id === ada.id);
    expect(adaProfile.display_name).toBe("Ada");
    expect(adaProfile).not.toHaveProperty("subscription_status");
    expect(json.profiles.find((p: { id: string }) => p.id === bob.id)).toHaveProperty("subscription_status");
  });
});

import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique } from "@/server/test/helpers";
import { GET, POST } from "./route";
import { DELETE } from "./[id]/route";

describe("/api/v1/recipe-favorites", () => {
  it("lets a reader favourite a public recipe and tells the owner", async () => {
    const ada = await makeUser("Ada");
    const olle = await makeUser("Olle");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Tacos", normalizedName: unique("t") } });

    expect((await call(POST, { as: null, body: { recipe_id: recipe.id } })).status).toBe(401);
    expect((await call(POST, { as: olle, body: { recipe_id: "x" } })).status).toBe(400);
    const res = await call(POST, { as: olle, body: { recipe_id: recipe.id, user_id: ada.id } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ recipe_id: recipe.id, user_id: olle.id });
    const notes = await prisma.notification.findMany({ where: { userId: ada.id, recipeId: recipe.id } });
    expect(notes).toEqual([expect.objectContaining({ kind: "recipe_liked", title: "New like", body: "Olle liked Tacos." })]);

    expect((await call(POST, { as: olle, body: { recipe_id: recipe.id } })).status).toBe(409);
    const mine = await call(GET, { as: olle });
    expect(mine.json.map((f: { recipe_id: string }) => f.recipe_id)).toContain(recipe.id);
    expect((await call(GET, { as: ada })).json.map((f: { user_id: string }) => f.user_id)).not.toContain(olle.id);

    expect((await call(DELETE, { as: olle, params: { id: recipe.id }, method: "DELETE" })).status).toBe(204);
    expect(await prisma.recipeFavorite.count({ where: { recipeId: recipe.id } })).toBe(0);
  });

  it("refuses a recipe the caller can't read, and doesn't notify you about your own like", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const secret = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Secret", normalizedName: unique("s"), isPublic: false } });
    expect((await call(POST, { as: eve, body: { recipe_id: secret.id } })).status).toBe(404);
    expect((await call(POST, { as: ada, body: { recipe_id: secret.id } })).status).toBe(200);
    expect(await prisma.notification.count({ where: { userId: ada.id, recipeId: secret.id } })).toBe(0);
    // Someone else's favourite can't be removed through your call.
    await call(DELETE, { as: eve, params: { id: secret.id }, method: "DELETE" });
    expect(await prisma.recipeFavorite.count({ where: { recipeId: secret.id } })).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, unique } from "@/server/test/helpers";
import { POST } from "./route";
import { DELETE, GET } from "./[...key]/route";

const photo = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: "image/jpeg" });
const form = (area: string, ownerId: string) => {
  const f = new FormData();
  f.set("area", area);
  f.set("owner_id", ownerId);
  f.set("file", photo(), "a.jpg");
  return f;
};

describe("/api/v1/files", () => {
  it("lets the cook upload a meal photo, participants read it, strangers neither", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const recipe = await prisma.recipe.create({ data: { ownerId: ada.id, name: "Soup", normalizedName: unique("soup") } });
    const meal = await prisma.meal.create({ data: { recipeId: recipe.id, createdBy: ada.id } });

    expect((await call(POST, { as: eve, form: form("meal-photos", meal.id) })).status).toBe(403);
    const up = await call(POST, { as: ada, form: form("meal-photos", meal.id) });
    expect(up.status).toBe(200);
    expect(up.json.key).toMatch(new RegExp(`^meal-photos/${meal.id}/[0-9a-f-]+\\.jpg$`));

    const params = { key: up.json.key.split("/") };
    const read = await call(GET, { as: ada, params, query: { json: "1" } });
    expect(read.status).toBe(200);
    const bytes = new Uint8Array(await (await fetch(read.json.url)).arrayBuffer());
    expect(bytes.length).toBe(7);

    expect((await call(GET, { as: eve, params, query: { json: "1" } })).status).toBe(404);
    expect((await call(DELETE, { as: eve, params, method: "DELETE" })).status).toBe(403);
    expect((await call(DELETE, { as: ada, params, method: "DELETE" })).status).toBe(204);
  });

  it("rejects keys outside the known areas", async () => {
    const ada = await makeUser("Ada");
    expect((await call(GET, { as: ada, params: { key: ["etc", "passwd"] } })).status).toBe(400);
    expect((await call(GET, { as: ada, params: { key: ["meal-photos", "..", "x"] } })).status).toBe(400);
  });
});

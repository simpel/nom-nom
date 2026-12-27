import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { enqueued } from "@/server/api/jobs";
import { call, makeUser, unique } from "@/server/test/helpers";
import { POST } from "./route";
import { DELETE, PATCH } from "./[id]/route";
import { POST as POST_TERM } from "../taxonomy-terms/route";
import { PATCH as PATCH_TERM } from "../taxonomy-terms/[id]/route";

describe("/api/v1/categories", () => {
  it("lets any signed-in user add and rename one; a new slug asks for a new photo", async () => {
    const ada = await makeUser("Ada");
    expect((await call(POST, { as: null, body: { name: "x" } })).status).toBe(401);
    expect((await call(POST, { as: ada, body: { name: " -- " } })).status).toBe(400);
    const name = unique("Ada Food");
    const res = await call(POST, { as: ada, body: { name } });
    expect(res.status).toBe(200);
    expect(res.json.slug).toBe(name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
    expect(enqueued).toContainEqual({ name: "generate-category-photo", data: { categoryId: res.json.id } });
    expect((await call(POST, { as: ada, body: { name: name.toUpperCase() } })).json.id).toBe(res.json.id);

    await prisma.category.update({ where: { id: res.json.id }, data: { photoPath: "category-photos/x/a.jpg" } });
    const bob = await makeUser("Bob");
    const renamed = await call(PATCH, { as: bob, params: { id: res.json.id }, body: { name: `${name} two` }, method: "PATCH" });
    expect(renamed.status).toBe(200);
    expect(renamed.json.photo_path).toBeNull();
    expect(enqueued).toContainEqual({ name: "delete-category-photo", data: { key: "category-photos/x/a.jpg" } });
    expect((await call(PATCH, { as: bob, params: { id: res.json.id }, body: {}, method: "PATCH" })).status).toBe(400);

    expect((await call(DELETE, { as: ada, params: { id: res.json.id }, method: "DELETE" })).status).toBe(403);
    await prisma.category.delete({ where: { id: res.json.id } });
    expect((await call(PATCH, { as: bob, params: { id: res.json.id }, body: { name: "y" }, method: "PATCH" })).status).toBe(404);
  });
});

describe("/api/v1/taxonomy-terms", () => {
  it("lets any signed-in user add and edit a term", async () => {
    const ada = await makeUser("Ada");
    const name = unique("Test Kind");
    expect((await call(POST_TERM, { as: ada, body: { dimension: "colour", name } })).status).toBe(400);
    const res = await call(POST_TERM, { as: ada, body: { dimension: "recipe_kind", name, aliases: [" Foo ", "foo"], rating_traits: ["saucy"] } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ dimension: "recipe_kind", aliases: ["foo"], rating_traits: ["saucy"] });
    expect(res.json.slug).toMatch(/^test_kind_/);
    expect((await call(POST_TERM, { as: ada, body: { dimension: "recipe_kind", name } })).status).toBe(409);
    const patched = await call(PATCH_TERM, { as: ada, params: { id: res.json.id }, body: { rating_traits: ["bogus"] }, method: "PATCH" });
    expect(patched.status).toBe(400);
    const ok = await call(PATCH_TERM, { as: ada, params: { id: res.json.id }, body: { aliases: ["Bar"] }, method: "PATCH" });
    expect(ok.json.aliases).toEqual(["bar"]);
    await prisma.taxonomyTerm.delete({ where: { id: res.json.id } });
  });
});

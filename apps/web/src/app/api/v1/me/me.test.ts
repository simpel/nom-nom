import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { POST as upload } from "../files/route";
import { GET as readFile } from "../files/[...key]/route";
import { GET, PATCH } from "./route";

const photoForm = (ownerId: string) => {
  const f = new FormData();
  f.set("area", "profile-photos");
  f.set("owner_id", ownerId);
  f.set("file", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], { type: "image/jpeg" }), "a.jpg");
  return f;
};

describe("/api/v1/me", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(GET, { as: null })).status).toBe(401);
    expect((await call(PATCH, { as: null, method: "PATCH", body: { first_name: "X" } })).status).toBe(401);
  });

  it("returns your own profile with its private fields", async () => {
    const ada = await makeUser("Ada");
    const { status, json } = await call(GET, { as: ada });
    expect(status).toBe(200);
    expect(json.id).toBe(ada.id);
    expect(json.display_name).toBe("Ada");
    expect(json).toHaveProperty("subscription_status");
    expect(json).toHaveProperty("notify_via_push", true);
  });

  it("updates names, unit system and notification preferences on your row only", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const res = await call(PATCH, {
      as: ada,
      method: "PATCH",
      body: { first_name: " Ada ", last_name: "Lovelace", display_name: "Ada L", unit_system: "imperial", notify_via_email: true, notify_recipe_like: false },
    });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ first_name: "Ada", last_name: "Lovelace", display_name: "Ada L", unit_system: "imperial", notify_via_email: true, notify_recipe_like: false });
    const bobRow = await prisma.profile.findUniqueOrThrow({ where: { id: bob.id } });
    expect(bobRow.displayName).toBe("Bob");
    expect(bobRow.unitSystem).toBeNull();
  });

  it("refuses billing fields, ids and unknown keys", async () => {
    const ada = await makeUser("Ada");
    for (const body of [
      { subscription_status: "active" },
      { subscription_expires_at: "2030-01-01T00:00:00Z" },
      { revenuecat_app_user_id: ada.id },
      { id: ada.id },
      { unit_system: "cubits" },
      { notify_via_push: "yes" },
    ]) {
      expect((await call(PATCH, { as: ada, method: "PATCH", body })).status).toBe(400);
    }
    const row = await prisma.profile.findUniqueOrThrow({ where: { id: ada.id } });
    expect(row.subscriptionStatus).toBeNull();
  });

  it("sets onboarding once, with the server's clock", async () => {
    const ada = await makeUser("Ada");
    const first = await call(PATCH, { as: ada, method: "PATCH", body: { onboarding_completed_at: "2001-01-01T00:00:00Z" } });
    expect(first.status).toBe(200);
    const at = new Date(first.json.onboarding_completed_at).getTime();
    expect(Math.abs(at - Date.now())).toBeLessThan(60_000);
    const again = await call(PATCH, { as: ada, method: "PATCH", body: { onboarding_completed_at: new Date().toISOString() } });
    expect(again.json.onboarding_completed_at).toBe(first.json.onboarding_completed_at);
  });

  it("stores a profile photo you uploaded, not someone else's, and removes the old one", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    const mine = (await call(upload, { as: ada, form: photoForm(ada.id) })).json.key as string;
    const theirs = (await call(upload, { as: bob, form: photoForm(bob.id) })).json.key as string;

    expect((await call(PATCH, { as: ada, method: "PATCH", body: { photo_path: theirs } })).status).toBe(400);
    expect((await call(PATCH, { as: ada, method: "PATCH", body: { photo_path: "meal-photos/x/y.jpg" } })).status).toBe(400);
    const set = await call(PATCH, { as: ada, method: "PATCH", body: { photo_path: mine } });
    expect(set.status).toBe(200);
    expect(set.json.photo_path).toBe(mine);

    const cleared = await call(PATCH, { as: ada, method: "PATCH", body: { photo_path: null } });
    expect(cleared.json.photo_path).toBeNull();
    const read = await call(readFile, { as: ada, params: { key: mine.split("/") }, query: { json: "1" } });
    expect((await fetch(read.json.url)).status).toBe(404);
  });
});

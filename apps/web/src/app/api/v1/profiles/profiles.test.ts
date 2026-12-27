import { describe, expect, it } from "vitest";
import { call, makeUser } from "@/server/test/helpers";
import { GET } from "./route";

describe("GET /api/v1/profiles", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(GET, { as: null, query: { ids: "x" } })).status).toBe(401);
  });

  it("returns anyone's profile, billing fields only on your own (profiles_select)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const { status, json } = await call(GET, { as: ada, query: { ids: `${ada.id},${eve.id}` } });
    expect(status).toBe(200);
    const mine = json.find((p: { id: string }) => p.id === ada.id);
    const theirs = json.find((p: { id: string }) => p.id === eve.id);
    expect(mine).toHaveProperty("subscription_status");
    expect(theirs.display_name).toBe("Eve");
    expect(theirs).not.toHaveProperty("subscription_status");
    expect(theirs).not.toHaveProperty("revenuecat_app_user_id");
  });

  it("rejects a missing or malformed id list", async () => {
    const ada = await makeUser("Ada");
    expect((await call(GET, { as: ada })).status).toBe(400);
    expect((await call(GET, { as: ada, query: { ids: "nope" } })).status).toBe(400);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser, type TestUser } from "@/server/test/helpers";
import { chatJson } from "@/server/recipes/ai-client";
import { POST as parse } from "./parse-recipe/route";
import { GET as profiles } from "../profiles/route";
import { PATCH as patchMe } from "../me/route";

vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(),
  embed: vi.fn(async () => null),
}));

const scan = (as: TestUser) => call(parse, { as, body: { images: [{ data: "aGk=" }] } });
const limit = (u: TestUser, usedAt: Date | null = null) =>
  prisma.profile.update({ where: { id: u.id }, data: { aiRecipeLimited: true, aiRecipeUsedAt: usedAt } });

describe("one AI recipe per day", () => {
  beforeEach(() => {
    vi.mocked(chatJson).mockReset();
    vi.mocked(chatJson).mockResolvedValue({ name: "Eggs", ingredient_groups: [], instructions: [] });
  });

  it("does not touch people without the limit", async () => {
    const ada = await makeUser("Ada");
    expect((await scan(ada)).status).toBe(200);
    expect((await scan(ada)).status).toBe(200);
  });

  it("stops a limited person's second scan before the model is called", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    expect((await scan(ada)).status).toBe(200);
    const calls = vi.mocked(chatJson).mock.calls.length;
    const second = await scan(ada);
    expect(second.status).toBe(429);
    expect(second.json.code).toBe("daily_limit");
    expect(vi.mocked(chatJson).mock.calls.length).toBe(calls);
  });

  it("lets only one of two scans at once through", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    const statuses = (await Promise.all([scan(ada), scan(ada)])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 429]);
  });

  it("allows a scan again the next day", async () => {
    const ada = await makeUser("Ada");
    await limit(ada, new Date(Date.now() - 86_400_000));
    expect((await scan(ada)).status).toBe(200);
  });

  it("does not count a failed scan", async () => {
    const ada = await makeUser("Ada");
    await limit(ada);
    vi.mocked(chatJson).mockRejectedValueOnce(new Error("model down"));
    expect((await scan(ada)).status).toBe(500);
    expect((await scan(ada)).status).toBe(200);
  });

  it("is hidden from other people and can't be lifted by the person", async () => {
    const ada = await makeUser("Ada");
    const bob = await makeUser("Bob");
    await limit(ada);
    const seen = await call(profiles, { as: bob, query: { ids: ada.id } });
    const row = seen.json.find((p: { id: string }) => p.id === ada.id);
    expect(row).toBeTruthy();
    expect(row).not.toHaveProperty("ai_recipe_limited");
    expect(row).not.toHaveProperty("ai_recipe_used_at");
    expect((await call(patchMe, { as: ada, method: "PATCH", body: { ai_recipe_limited: false } })).status).toBe(400);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/admin/party-insights", () => ({
  processStalePartyInsights: vi.fn(async () => ({ updated: 2, skipped: 0, errors: 0 })),
}));

import { processStalePartyInsights } from "@/server/admin/party-insights";
import { GET } from "./route";

const get = (authorization?: string) =>
  GET(new Request("http://localhost:3060/api/cron/insights", { headers: authorization ? { authorization } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(processStalePartyInsights).mockClear();
});

describe("GET /api/cron/insights", () => {
  it("refuses everyone when CRON_SECRET is not set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await get("Bearer ")).status).toBe(401);
    expect(processStalePartyInsights).not.toHaveBeenCalled();
  });

  it("refuses a wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await get()).status).toBe(401);
    expect((await get("Bearer wrong")).status).toBe(401);
    expect(processStalePartyInsights).not.toHaveBeenCalled();
  });

  it("regenerates five stale parties with the right secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const res = await get("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, updated: 2, skipped: 0, errors: 0 });
    expect(processStalePartyInsights).toHaveBeenCalledWith({ batchLimit: 5 });
  });
});

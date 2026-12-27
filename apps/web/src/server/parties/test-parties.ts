import { expect } from "vitest";
import { POST } from "@/app/api/v1/parties/route";
import { call, type TestUser } from "@/server/test/helpers";

/** Test helpers for the parties module. */
export type TestParty = { id: string; invite_code: string; is_public: boolean; photo_paths: string[]; photo_path: string | null };

export async function createParty(as: TestUser, body: Record<string, unknown> = {}): Promise<TestParty> {
  const res = await call(POST, { as, body: { name: "Friday Feast", ...body } });
  expect(res.status).toBe(200);
  return res.json.party;
}

export function photoForm(partyId: string): FormData {
  const f = new FormData();
  f.set("area", "party-photos");
  f.set("owner_id", partyId);
  f.set("file", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])], { type: "image/jpeg" }), "a.jpg");
  return f;
}

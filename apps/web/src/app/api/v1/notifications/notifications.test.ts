import { describe, expect, it } from "vitest";
import { prisma } from "@nom-nom/db";
import { call, makeUser } from "@/server/test/helpers";
import { GET } from "./route";
import { DELETE, PATCH } from "./[id]/route";
import { POST as readAll } from "./read-all/route";

const note = (userId: string, title = "Hi") =>
  prisma.notification.create({ data: { userId, kind: "party_joined", title, body: "…" } });

describe("/api/v1/notifications", () => {
  it("needs a signed-in caller", async () => {
    expect((await call(GET, { as: null })).status).toBe(401);
    expect((await call(readAll, { as: null, method: "POST" })).status).toBe(401);
  });

  it("lists only your own, newest first (notifications_select_own)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const older = await note(ada.id, "older");
    const newer = await note(ada.id, "newer");
    const hers = await note(eve.id);
    const { status, json } = await call(GET, { as: ada });
    expect(status).toBe(200);
    expect(json.map((n: { id: string }) => n.id)).toEqual([newer.id, older.id]);
    expect(json.map((n: { id: string }) => n.id)).not.toContain(hers.id);
  });

  it("marks one read and unread with the server's clock", async () => {
    const ada = await makeUser("Ada");
    const n = await note(ada.id);
    const read = await call(PATCH, { as: ada, method: "PATCH", params: { id: n.id }, body: { read_at: "1999-01-01T00:00:00Z" } });
    expect(read.status).toBe(200);
    expect(Math.abs(new Date(read.json.read_at).getTime() - Date.now())).toBeLessThan(60_000);
    const unread = await call(PATCH, { as: ada, method: "PATCH", params: { id: n.id }, body: { read: false } });
    expect(unread.json.read_at).toBeNull();
    expect((await call(PATCH, { as: ada, method: "PATCH", params: { id: n.id }, body: { read: true } })).json.read_at).not.toBeNull();
  });

  it("rejects an empty or invalid patch", async () => {
    const ada = await makeUser("Ada");
    const n = await note(ada.id);
    expect((await call(PATCH, { as: ada, method: "PATCH", params: { id: n.id }, body: {} })).status).toBe(400);
    expect((await call(PATCH, { as: ada, method: "PATCH", params: { id: n.id }, body: { read: "yes" } })).status).toBe(400);
  });

  it("hides someone else's notification: 404 on update and delete (notifications_update/delete_own)", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    const n = await note(ada.id);
    expect((await call(PATCH, { as: eve, method: "PATCH", params: { id: n.id }, body: { read: true } })).status).toBe(404);
    expect((await call(DELETE, { as: eve, method: "DELETE", params: { id: n.id } })).status).toBe(404);
    expect((await call(DELETE, { as: eve, method: "DELETE", params: { id: "not-a-uuid" } })).status).toBe(400);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).readAt).toBeNull();
  });

  it("deletes your own", async () => {
    const ada = await makeUser("Ada");
    const n = await note(ada.id);
    expect((await call(DELETE, { as: ada, method: "DELETE", params: { id: n.id } })).status).toBe(204);
    expect(await prisma.notification.findUnique({ where: { id: n.id } })).toBeNull();
  });

  it("marks all of yours read, nobody else's", async () => {
    const ada = await makeUser("Ada");
    const eve = await makeUser("Eve");
    await note(ada.id);
    await note(ada.id);
    const hers = await note(eve.id);
    const res = await call(readAll, { as: ada, method: "POST" });
    expect(res.status).toBe(200);
    expect(res.json.count).toBe(2);
    expect(await prisma.notification.count({ where: { userId: ada.id, readAt: null } })).toBe(0);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: hers.id } })).readAt).toBeNull();
  });
});

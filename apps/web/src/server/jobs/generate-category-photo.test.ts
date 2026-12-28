import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@nom-nom/db";
import { enqueued } from "@/server/api/jobs";
import { deleteObject } from "@/server/api/storage";
import { unique } from "@/server/test/helpers";
import { run } from "./generate-category-photo";

// A 1x1 PNG header is enough for detectImageFormat.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const ai = vi.hoisted(() => ({ prompts: [] as string[], users: [] as string[], onImage: undefined as undefined | (() => Promise<void>) }));
vi.mock("@/server/recipes/ai-client", async (original) => ({
  ...(await original<typeof import("@/server/recipes/ai-client")>()),
  chatJson: vi.fn(async (opts: { user: string; parse: (c: string) => unknown }) => {
    ai.users.push(opts.user);
    return opts.parse(JSON.stringify({ resolved_category: "Test Kitchen", resolved_dishes: "a bowl of test stew", vessels_narrative: "one clay pot" }));
  }),
  generateImage: vi.fn(async (_feature: string, prompt: string) => {
    ai.prompts.push(prompt);
    await ai.onImage?.();
    return { bytes: PNG, base64: "" };
  }),
}));

const madeIds: string[] = [];
const madeKeys: string[] = [];
afterAll(async () => {
  await prisma.category.deleteMany({ where: { id: { in: madeIds } } });
  for (const key of madeKeys) await deleteObject(key).catch(() => {});
});

async function category(photoPath: string | null = null) {
  const slug = unique("testkitchen");
  const row = await prisma.category.create({ data: { slug, name: "Test", photoPath } });
  madeIds.push(row.id);
  return row;
}

describe("generate-category-photo", () => {
  it("draws the spread, stores it under the slug and sets photo_path", async () => {
    const c = await category();
    await run({ categoryId: c.id });
    const saved = await prisma.category.findUniqueOrThrow({ where: { id: c.id } });
    expect(saved.photoPath).toMatch(new RegExp(`^category-photos/${c.slug}/[0-9a-f-]+\\.png$`));
    madeKeys.push(saved.photoPath!);
    expect(ai.users.at(-1)).toBe("Category: Test");
    expect(ai.prompts.at(-1)).toContain("Test Kitchen category");
    expect(ai.prompts.at(-1)).toContain("served on one clay pot");
  });

  it("skips a missing category or one that already has a photo for its slug", async () => {
    const c = await category();
    await prisma.category.update({ where: { id: c.id }, data: { photoPath: `category-photos/${c.slug}/x.png` } });
    const before = ai.prompts.length;
    await run({ categoryId: c.id });
    await run({ categoryId: "019400ab-0000-7000-8000-000000000003" });
    expect(ai.prompts.length).toBe(before);
  });

  it("replaces a photo from an older slug and queues its removal", async () => {
    const c = await category("category-photos/old-slug/x.png");
    await run({ categoryId: c.id });
    const saved = await prisma.category.findUniqueOrThrow({ where: { id: c.id } });
    madeKeys.push(saved.photoPath!);
    expect(saved.photoPath).toContain(`category-photos/${c.slug}/`);
    expect(enqueued).toContainEqual({ name: "delete-category-photo", data: { key: "category-photos/old-slug/x.png" } });
  });

  it("drops its photo when the category was renamed while it ran", async () => {
    const c = await category();
    ai.onImage = async () => {
      await prisma.category.update({ where: { id: c.id }, data: { slug: unique("renamed") } });
    };
    await run({ categoryId: c.id });
    ai.onImage = undefined;
    expect((await prisma.category.findUniqueOrThrow({ where: { id: c.id } })).photoPath).toBeNull();
  });
});

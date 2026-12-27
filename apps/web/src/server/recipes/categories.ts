import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@nom-nom/db";
import { enqueue } from "@/server/api/jobs";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * sync_recipe_cuisines_to_categories: every comma-separated part of a
 * recipe's cuisine gets a category row if its slug has none. Returns the ids
 * of the categories it created; pass them to `categoryPhotosFor` after the
 * transaction commits (the old insert trigger asked for their photos).
 */
export async function syncCuisineCategories(db: Db, cuisine: string | null | undefined): Promise<string[]> {
  if (!cuisine?.trim()) return [];
  const created: string[] = [];
  for (const raw of cuisine.split(",")) {
    const part = raw.trim();
    const slug = part.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!slug) continue;
    const rows = await db.$queryRaw<{ id: string }[]>`
      insert into categories (id, slug, name, updated_at)
      values (${randomUUID()}::uuid, ${slug}, initcap(${part}), now())
      on conflict (slug) do nothing
      returning id`;
    created.push(...rows.map((r) => r.id));
  }
  return created;
}

/** trigger_category_photo_generation for categories that have no photo. */
export async function categoryPhotosFor(categoryIds: string[]): Promise<void> {
  for (const categoryId of categoryIds) await enqueue("generate-category-photo", { categoryId });
}

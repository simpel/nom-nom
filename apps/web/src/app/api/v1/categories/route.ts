import { z } from "zod";
import { db, route } from "@/server/api/handler";
import { badRequest } from "@/server/api/errors";
import { categoryPhotosFor } from "@/server/recipes/categories";
import { categorySlug, tidy } from "@/server/recipes/text";

const body = z.object({ name: z.string().max(100).transform(tidy) });

/**
 * createCategory: any signed-in user may add one (categories_insert). Find
 * or create by slug; a new category gets its photo generated (the old insert
 * trigger).
 */
export const POST = route(async ({ body: read }) => {
  const { name } = await read(body);
  const slug = categorySlug(name);
  if (!slug) throw badRequest("A category needs a name.");
  const existing = await db.orm.public.Category.first({ slug });
  if (existing) return existing;
  const category = await db.orm.public.Category.create({ slug, name });
  await categoryPhotosFor([category.id]);
  return category;
});

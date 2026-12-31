import { z } from "zod";
import { db, idParam, route } from "@/server/api/handler";
import { badRequest, forbidden, notFound } from "@/server/api/errors";
import { enqueue } from "@/server/api/jobs";
import { categoryPhotosFor } from "@/server/recipes/categories";
import { categorySlug, tidy } from "@/server/recipes/text";

type Params = { id: string };
const body = z.object({ name: z.string().max(100).transform(tidy) });

/**
 * updateCategory: any signed-in user (categories_update). A new slug drops
 * the old photo and asks for a new one (the old update trigger).
 */
export const PATCH = route<Params>(async ({ params, body: read }) => {
  const { id } = idParam.parse(params);
  const { name } = await read(body);
  const slug = categorySlug(name);
  if (!slug) throw badRequest("A category needs a name.");
  const before = await db.orm.public.Category.first({ id });
  if (!before) throw notFound("That category");

  const slugChanged = slug !== before.slug;
  const updated = await db.orm.public.Category.where({ id }).updateFirst({
    name,
    slug,
    ...(slugChanged ? { photoPath: null } : {}),
  });
  if (!updated) throw notFound("That category");
  if (slugChanged && before.photoPath) await enqueue("delete-category-photo", { key: before.photoPath });
  if (!updated.photoPath && (slugChanged || name !== before.name)) await categoryPhotosFor([id]);
  return updated;
});

/**
 * Categories had no delete policy, so the app's delete never removed a row.
 * Admins may delete one; its photo goes too (category_photo_cleanup_trigger).
 */
export const DELETE = route<Params>(async ({ user, params }) => {
  if (user.role !== "admin") throw forbidden("Only admins can delete categories.");
  const { id } = idParam.parse(params);
  const category = await db.orm.public.Category.first({ id });
  if (!category) throw notFound("That category");
  await db.orm.public.Category.where({ id }).deleteFirst();
  if (category.photoPath) await enqueue("delete-category-photo", { key: category.photoPath });
  return null;
});

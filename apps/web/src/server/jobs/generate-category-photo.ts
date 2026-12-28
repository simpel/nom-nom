import { z } from "zod";
import { prisma } from "@nom-nom/db";
import { enqueue } from "@/server/api/jobs";
import { deleteObject, putObject } from "@/server/api/storage";
import { generateImage } from "@/server/recipes/ai-client";
import { categoryPhotoPrompt, detectImageFormat } from "@/server/recipes/photos/prompts";
import { resolveCategoryBrief } from "./recipe/category-brief";

/**
 * Port of functions/generate-recipe-photo in category mode
 * (trigger_category_photo_generation): a spread of the category's signature
 * dishes on the shared oak-table setting, saved under
 * `category-photos/<slug>/…` and set as categories.photo_path. Queued for a
 * new category, or one renamed without a photo.
 */

const data = z.object({ categoryId: z.uuid() });

/** True when `photoPath` is a photo stored for this slug. */
const isPhotoFor = (photoPath: string | null, slug: string) => Boolean(photoPath?.startsWith(`category-photos/${slug}/`));

export async function run(input: Record<string, unknown>): Promise<void> {
  const { categoryId } = data.parse(input);
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category || isPhotoFor(category.photoPath, category.slug)) return;

  const brief = await resolveCategoryBrief(category.name.trim() || category.slug);
  const prompt = categoryPhotoPrompt(brief.category, brief.dishes, brief.vessels);
  const image = await generateImage("generate-recipe-photo", prompt, { type: "recipe_photo", entityId: category.id });
  const key = await putObject("category-photos", category.slug, image.bytes, detectImageFormat(image.bytes).contentType);

  // Only if nothing changed meanwhile (a rename, or another run that finished first).
  const { count } = await prisma.category.updateMany({
    where: { id: category.id, slug: category.slug, photoPath: category.photoPath },
    data: { photoPath: key },
  });
  if (!count) {
    await deleteObject(key);
    return;
  }
  // A photo left over from an older slug.
  if (category.photoPath) await enqueue("delete-category-photo", { key: category.photoPath });
}

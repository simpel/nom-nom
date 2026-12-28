import { z } from "zod";
import { deleteObject, parseKey } from "@/server/api/storage";

const data = z.object({ key: z.string().min(1) });

/** Removes a category's old photo after a rename or delete (trigger_category_photo_cleanup). */
export async function run(input: Record<string, unknown>): Promise<void> {
  const { key } = data.parse(input);
  if (parseKey(key).area !== "category-photos") throw new Error(`not a category photo: ${key}`);
  await deleteObject(key);
}

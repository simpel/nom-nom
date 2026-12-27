import { z } from "zod";
import { prisma, Prisma, type Recipe } from "@nom-nom/db";
import { readableRecipes } from "@/server/api/access";
import { badRequest, forbidden, notFound } from "@/server/api/errors";
import { enqueue } from "@/server/api/jobs";
import { deleteObject, deletePrefix, keysBelongTo } from "@/server/api/storage";
import { categoryPhotosFor, syncCuisineCategories } from "./categories";
import { ingredientGroupsSchema, normalizeName, tidy } from "./text";

const name = z.string().max(200).transform(tidy).refine((n) => normalizeName(n).length > 0, "A recipe needs a name.");
const optionalText = z.string().max(200).nullable().optional()
  .transform((v) => (v === undefined ? undefined : v?.trim() || null));
const optionalId = z.uuid().nullable().optional();

/** The columns the owner may set (recipes_insert_own / recipes_update_own); everything else is the server's. */
const fields = {
  cuisine: optionalText,
  cuisine_id: optionalId,
  cooking_method_id: optionalId,
  recipe_kind_id: optionalId,
  serves: z.number().int().min(1).max(100).nullable().optional(),
  effort: z.number().int().min(0).max(3).nullable().optional(),
  is_public: z.boolean().optional(),
  ingredient_groups: ingredientGroupsSchema.optional(),
  instructions: z.array(z.string().max(5000)).max(200).optional()
    .transform((steps) => steps?.map((s) => s.trim()).filter(Boolean)),
};

export const newRecipe = z.object({ name, ...fields });
export const recipePatch = z.object({
  name: name.optional(),
  photo_paths: z.array(z.string()).max(30).optional(),
  recipe_photo_paths: z.array(z.string()).max(30).optional(),
  ...fields,
});

function columns(body: z.infer<typeof recipePatch>) {
  const data: Prisma.RecipeUncheckedUpdateInput = {};
  if (body.name !== undefined) Object.assign(data, { name: body.name, normalizedName: normalizeName(body.name) });
  if (body.cuisine !== undefined) data.cuisine = body.cuisine;
  if (body.cuisine_id !== undefined) data.cuisineId = body.cuisine_id;
  if (body.cooking_method_id !== undefined) data.cookingMethodId = body.cooking_method_id;
  if (body.recipe_kind_id !== undefined) data.recipeKindId = body.recipe_kind_id;
  if (body.serves !== undefined) data.serves = body.serves;
  if (body.effort !== undefined) data.effort = body.effort;
  if (body.is_public !== undefined) data.isPublic = body.is_public;
  if (body.ingredient_groups !== undefined) data.ingredientGroups = body.ingredient_groups;
  if (body.instructions !== undefined) data.instructions = body.instructions;
  if (body.photo_paths !== undefined) data.photoPaths = [...new Set(body.photo_paths)];
  if (body.recipe_photo_paths !== undefined) data.recipePhotoPaths = [...new Set(body.recipe_photo_paths)];
  return data;
}

/** The recipe if the caller may read it (recipes_select), else 404. */
export async function findReadable(uid: string, id: string): Promise<Recipe> {
  const recipe = await prisma.recipe.findFirst({ where: { AND: [{ id }, readableRecipes(uid)] } });
  if (!recipe) throw notFound("That recipe");
  return recipe;
}

/** The recipe if the caller owns it: 404 when they can't see it, 403 when they can but don't own it. */
export async function findOwned(uid: string, id: string): Promise<Recipe> {
  const recipe = await findReadable(uid, id);
  if (recipe.ownerId !== uid) throw forbidden("Only the recipe's owner can change it.");
  return recipe;
}

/**
 * findOrCreateRecipe: the caller's recipe with this name, else a new one.
 * A recipe they deleted earlier under the same name is brought back.
 */
export async function createRecipe(uid: string, body: z.infer<typeof newRecipe>): Promise<Recipe> {
  const normalizedName = normalizeName(body.name);
  const existing = await prisma.recipe.findUnique({ where: { ownerId_normalizedName: { ownerId: uid, normalizedName } } });
  if (existing) {
    return existing.isDeleted ? prisma.recipe.update({ where: { id: existing.id }, data: { isDeleted: false } }) : existing;
  }
  const { recipe, categories } = await prisma.$transaction(async (tx) => {
    const recipe = await tx.recipe.create({
      data: { ...(columns(body) as Prisma.RecipeUncheckedCreateInput), ownerId: uid, name: body.name, normalizedName },
    });
    return { recipe, categories: await syncCuisineCategories(tx, recipe.cuisine) };
  });
  await categoryPhotosFor(categories);
  // The old insert triggers: embed, canonicalise ingredients, analyse steps.
  await enqueue("embed-recipe", { recipeId: recipe.id });
  await enqueue("canonicalize-ingredients", { recipeId: recipe.id });
  await enqueue("analyze-recipe-steps", { recipeId: recipe.id });
  return recipe;
}

/** Deep equality that ignores key order (jsonb reorders keys). */
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]))
    : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** The `[id]` path segment; anything but a uuid is a recipe that doesn't exist. */
export function pathId(params: { id?: unknown }): string {
  const parsed = z.uuid().safeParse(params.id);
  if (!parsed.success) throw notFound("That recipe");
  return parsed.data;
}

export async function updateRecipe(recipe: Recipe, body: z.infer<typeof recipePatch>): Promise<Recipe> {
  const data = columns(body);
  for (const keys of [body.photo_paths, body.recipe_photo_paths]) {
    if (keys && !keysBelongTo(keys, "recipe-photos", recipe.id)) throw badRequest("Photos must be uploaded to this recipe.");
  }
  const ingredientsChanged = body.ingredient_groups !== undefined && !same(body.ingredient_groups, recipe.ingredientGroups);
  const stepsChanged = body.instructions !== undefined && !same(body.instructions, recipe.instructions);
  // Changing what goes in resets the health score (the app did this before saving).
  if (ingredientsChanged || stepsChanged) {
    Object.assign(data, { healthScore: null, healthVerdict: null, healthRationale: null, healthBreakdown: Prisma.DbNull });
  }
  if (!Object.keys(data).length) return recipe;

  const cuisineChanged = body.cuisine !== undefined && body.cuisine !== recipe.cuisine;
  const { updated, categories } = await prisma.$transaction(async (tx) => {
    const updated = await tx.recipe.update({ where: { id: recipe.id }, data });
    return { updated, categories: cuisineChanged ? await syncCuisineCategories(tx, updated.cuisine) : [] };
  });
  await categoryPhotosFor(categories);
  await removeDroppedPhotos(recipe, updated);
  const contentChanged = ["name", "cuisine", "ingredient_groups", "instructions", "recipe_kind_id", "cooking_method_id", "cuisine_id"]
    .some((k) => body[k as keyof typeof body] !== undefined);
  if (contentChanged) await enqueue("embed-recipe", { recipeId: recipe.id });
  if (ingredientsChanged) await enqueue("canonicalize-ingredients", { recipeId: recipe.id });
  if (ingredientsChanged || stepsChanged) await enqueue("analyze-recipe-steps", { recipeId: recipe.id });
  return updated;
}

/** Photos no longer on the recipe are removed from storage (the app deleted them itself before). */
async function removeDroppedPhotos(before: Recipe, after: Recipe) {
  const kept = new Set([...after.photoPaths, ...after.recipePhotoPaths]);
  const dropped = [...before.photoPaths, ...before.recipePhotoPaths].filter((k) => !kept.has(k));
  await Promise.all(dropped.map((key) => deleteObject(key).catch((e) => console.warn("[recipes] photo cleanup", key, e))));
}

/**
 * A recipe that meals point at is hidden (is_deleted), as the app did, so
 * those meals keep their recipe; one nobody cooked is removed with its photos.
 */
export async function deleteRecipe(recipe: Recipe): Promise<void> {
  const cooked = await prisma.meal.count({ where: { recipeId: recipe.id } });
  if (cooked) {
    await prisma.recipe.update({ where: { id: recipe.id }, data: { isDeleted: true } });
    return;
  }
  await prisma.recipe.delete({ where: { id: recipe.id } });
  await deletePrefix("recipe-photos", recipe.id).catch((e) => console.warn("[recipes] photo cleanup", recipe.id, e));
}

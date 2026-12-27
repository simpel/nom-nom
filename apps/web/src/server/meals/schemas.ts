import { z } from "zod";

/** The columns of a meal its cook may set. Unknown keys (created_by, ids, timestamps) are dropped. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.").refine((s) => !Number.isNaN(Date.parse(s)), "Not a date.");
const photoPaths = z.array(z.string().min(1).max(300)).max(20);

export const mealFields = {
  recipe_id: z.uuid(),
  title: z.string().trim().max(200).nullable().transform((s) => (s ? s : null)),
  eaten_on: day,
  notes: z.string().max(20000),
  photo_paths: photoPaths,
  effort: z.number().int().min(0).max(3).nullable(),
  repeat_desire: z.number().int().min(0).max(2).nullable(),
};

export const newMeal = z.object({
  ...mealFields,
  title: mealFields.title.optional(),
  eaten_on: day.optional(),
  notes: mealFields.notes.optional(),
  photo_paths: photoPaths.optional(),
  effort: mealFields.effort.optional(),
  repeat_desire: mealFields.repeat_desire.optional(),
});

export const mealPatch = z.object(mealFields).partial();

export const toDay = (s: string) => new Date(`${s}T00:00:00.000Z`);

/** A rating's answers (the viewer's own row; nobody rates for anybody else). */
export const ratingFields = {
  reaction: z.number().int().min(-1).max(5),
  tags: z.array(z.string().min(1).max(60)).max(40),
  plate: z.number().int().min(0).max(3).nullable(),
  again: z.number().int().min(0).max(2).nullable(),
  note: z.string().max(5000).nullable().transform((s) => (s?.trim() ? s.trim() : null)),
};

export const ratingPut = z.object({
  meal_id: z.uuid(),
  reaction: ratingFields.reaction,
  tags: ratingFields.tags.default([]),
  plate: ratingFields.plate.default(null),
  again: ratingFields.again.default(null),
  note: ratingFields.note.default(null),
});

export const ratingPatch = z.object(ratingFields).partial();

export const newInvite = z
  .object({
    meal_id: z.uuid(),
    invitee_id: z.uuid().optional(),
    invitee_email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  })
  .refine((b) => !!b.invitee_id !== !!b.invitee_email, "Send either invitee_id or invitee_email.");

export const invitePatch = z.object({ status: z.enum(["accepted", "declined"]) });

const eaterName = z.string().trim().min(1).max(100);
export const newEater = z.object({ name: eaterName, sort_index: z.number().int().min(0).max(10000).optional() });
export const eaterPatch = z
  .object({ name: eaterName, is_active: z.boolean(), sort_index: z.number().int().min(0).max(10000) })
  .partial();
export const eaterOrder = z.object({ ids: z.array(z.uuid()).min(1).max(200) });

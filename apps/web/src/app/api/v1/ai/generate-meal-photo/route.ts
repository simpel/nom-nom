import { z } from "zod";
import { route } from "@/server/api/handler";
import { generateMealPhoto } from "@/server/recipes/photos/generate";

const body = z.object({ meal_id: z.uuid() });

/** A photo of the meal laid for eating (generate-meal-photo). The cook, with Pro. */
export const POST = route(async ({ user, body: read }) => {
  const { meal_id } = await read(body);
  return Response.json(await generateMealPhoto(user, meal_id));
});

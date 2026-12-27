import { z } from "zod";
import { embed, matchRecipe } from "./ai";

export const Recommendation = z.object({
  title: z.string(),
  description: z.string(),
  cuisine: z.string().nullable().optional(),
  recipe_id: z.string().uuid().nullable().optional(),
});

export const HealthAnalysis = z.object({
  score: z.number(),
  summary: z.string(),
  details: z.array(z.string()),
});

export type InsightResult = { success: true; skipped?: boolean } | { success: false; error: string; status?: number };

/** Links each AI recommendation to the closest existing recipe by embedding; a failed lookup leaves it unlinked. */
export async function linkRecommendations(recs: z.infer<typeof Recommendation>[]): Promise<void> {
  for (const rec of recs) {
    try {
      const id = await matchRecipe(await embed(`${rec.title} - ${rec.cuisine || ""} - ${rec.description || ""}`));
      if (id) rec.recipe_id = id;
    } catch (error) {
      console.warn("Recommendation embedding match failed:", error);
    }
  }
}

/** Counts per cuisine. */
export function cuisineCounts(items: { cuisine?: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of items) if (m.cuisine) out[m.cuisine] = (out[m.cuisine] || 0) + 1;
  return out;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A failed result as the admin API's JSON error (404/400 where known, else 500). */
export function failure(res: Extract<InsightResult, { success: false }>) {
  return Response.json({ error: res.error || "Generation failed" }, { status: res.status ?? 500 });
}

/** Reads a JSON body, or {} when it is empty or not JSON. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

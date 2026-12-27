import OpenAI from "openai";
import { prisma, type GenerationType } from "@nom-nom/db";

let client: OpenAI | undefined;

/** The OpenAI client (OPENAI_API_KEY). Throws when the key is missing. */
export function openai(): OpenAI {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set.");
  client ??= new OpenAI();
  return client;
}

/**
 * The model for a feature, set at /admin/ai-config: the feature's row, else
 * `default-<kind>`. Throws when neither is set, so a misconfiguration shows
 * instead of silently using some other model. Feature ids are listed in
 * src/app/admin/ai-config/features.ts.
 */
export async function featureModel(featureId: string, kind: "text" | "image"): Promise<string> {
  const rows = await prisma.aiFeatureConfig.findMany({
    where: { featureId: { in: [featureId, `default-${kind}`] } },
  });
  const model = (id: string) => rows.find((r) => r.featureId === id)?.modelName;
  const resolved = model(featureId) || model(`default-${kind}`);
  if (!resolved) throw new Error(`No AI model set for ${featureId} and no ${kind} default; set one at /admin/ai-config.`);
  // Configs written for the old AI Gateway carry a provider prefix.
  return resolved.replace(/^openai\//, "");
}

export const EMBEDDING_MODEL = "text-embedding-3-small";

/** Records a generation in generation_logs: running, then success or error. */
export async function logGeneration<T>(
  entry: { type: GenerationType; entityId: string; targetId?: string | null; prompt?: string | null; model?: string | null },
  work: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  const log = await prisma.generationLog.create({
    data: { generationType: entry.type, entityId: entry.entityId, targetId: entry.targetId ?? null, prompt: entry.prompt ?? null, modelUsed: entry.model ?? null, status: "running" },
  });
  try {
    const result = await work();
    await prisma.generationLog.update({ where: { id: log.id }, data: { status: "success", durationMs: Date.now() - started } });
    return result;
  } catch (error) {
    await prisma.generationLog.update({
      where: { id: log.id },
      data: { status: "error", errorMessage: error instanceof Error ? error.message : String(error), durationMs: Date.now() - started },
    });
    throw error;
  }
}

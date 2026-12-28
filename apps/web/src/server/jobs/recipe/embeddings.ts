import { EMBEDDING_MODEL, openai } from "@/server/api/openai";

/**
 * Embeddings for the recipe jobs. Unlike `embed` in recipes/ai-client.ts
 * (which returns null so a request can fall back), a failure throws here, so
 * pg-boss retries the job. Tests `vi.mock` this file.
 */
export async function embedTexts(input: string[]): Promise<number[][]> {
  if (!input.length) return [];
  const result = await openai().embeddings.create({ model: EMBEDDING_MODEL, input });
  const vectors = [...result.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  if (vectors.length !== input.length || vectors.some((v) => !v?.length)) {
    throw new Error(`Expected ${input.length} embeddings, got ${vectors.length}.`);
  }
  return vectors;
}

/** A pgvector literal: pass as `${toVector(v)}::vector`. */
export const toVector = (embedding: number[]) => `[${embedding.join(",")}]`;

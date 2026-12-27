import { prisma, type GenerationType } from "@nom-nom/db";
import { EMBEDDING_MODEL, openai } from "@/server/api/openai";

/**
 * The OpenAI calls the admin tools make, one function each so tests can
 * `vi.mock("@/server/admin/ai")` around them.
 */

/** A JSON-object chat completion: the model's raw content string. */
export async function chatJson(model: string, system: string, user: string, temperature: number): Promise<string> {
  const completion = await openai().chat.completions.create({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
    temperature,
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("Empty AI response");
  return content;
}

/** One embedding (EMBEDDING_MODEL, 1536 dimensions). */
export async function embed(input: string): Promise<number[]> {
  const res = await openai().embeddings.create({ model: EMBEDDING_MODEL, input });
  const vector = res.data[0]?.embedding;
  if (!vector) throw new Error("Empty embedding response");
  return vector;
}

/** The ids of the models the OpenAI key can use, sorted; null when OPENAI_API_KEY is not set. */
export async function listModels(): Promise<string[] | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  const ids: string[] = [];
  for await (const model of openai().models.list()) ids.push(model.id);
  return ids.sort();
}

/** A pgvector literal for raw SQL: `${toVector(v)}::vector`. */
export const toVector = (v: number[]) => `[${v.join(",")}]`;

/**
 * The closest public, live recipe to an embedding above `threshold` cosine
 * similarity (the old `match_recipes` RPC, limited to recipes anyone may read).
 */
export async function matchRecipe(embedding: number[], threshold = 0.2): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    select id from recipes
    where embedding is not null and is_public and not is_deleted
      and 1 - (embedding <=> ${toVector(embedding)}::vector) > ${threshold}
    order by embedding <=> ${toVector(embedding)}::vector
    limit 1`;
  return rows[0]?.id ?? null;
}

/**
 * Runs one generation and records it in generation_logs with its prompt,
 * model, response, status and duration, which the admin log views show.
 * (`logGeneration` in server/api/openai.ts records no response.)
 */
export async function loggedGeneration(
  entry: { type: GenerationType; entityId: string; prompt: string; model: string },
  work: () => Promise<string>,
): Promise<string> {
  const started = Date.now();
  const log = await prisma.generationLog.create({
    data: { generationType: entry.type, entityId: entry.entityId, prompt: entry.prompt, modelUsed: entry.model, status: "running" },
  });
  try {
    const response = await work();
    await prisma.generationLog.update({ where: { id: log.id }, data: { status: "success", response, durationMs: Date.now() - started } });
    return response;
  } catch (error) {
    await prisma.generationLog.update({
      where: { id: log.id },
      data: { status: "error", errorMessage: error instanceof Error ? error.message : String(error), durationMs: Date.now() - started },
    });
    throw error;
  }
}

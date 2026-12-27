import type { GenerationType } from "@nom-nom/db";
import { ApiError } from "@/server/api/errors";
import { EMBEDDING_MODEL, featureModel, logGeneration, openai } from "@/server/api/openai";

/**
 * The only place the recipe module talks to OpenAI, so tests can `vi.mock`
 * this file and exercise the endpoints without a key. Each call resolves its
 * feature's model (/admin/ai-config) and, when `log` is given, records the
 * generation in generation_logs.
 */

export type LogEntry = { type: GenerationType; entityId: string; targetId?: string | null; prompt?: string | null };

export type UserContent =
  | string
  | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

export const NIL_UUID = "00000000-0000-0000-0000-000000000000";

/** A model failure the caller sees as 502. */
export const aiFailed = (message: string) => new ApiError(502, message, "ai_failed");

/**
 * One JSON-mode chat completion, parsed by `parse`. A reply `parse` rejects
 * (returns null) is retried up to `attempts` times, then throws 502.
 */
export async function chatJson<T>(opts: {
  feature: string;
  system: string;
  user: UserContent;
  parse: (content: string) => T | null;
  attempts?: number;
  log?: LogEntry;
}): Promise<T> {
  const model = await featureModel(opts.feature, "text");
  const work = async () => {
    let last = "";
    for (let attempt = 0; attempt < (opts.attempts ?? 1); attempt++) {
      const completion = await openai().chat.completions.create({
        model,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        response_format: { type: "json_object" },
      });
      last = completion.choices[0]?.message?.content ?? "";
      const parsed = last ? opts.parse(last) : null;
      if (parsed !== null) return parsed;
    }
    throw aiFailed(`The model returned no usable answer: ${last.slice(0, 300)}`);
  };
  return opts.log ? logGeneration({ ...opts.log, model }, work) : work();
}

export type GeneratedImage = { bytes: Uint8Array; base64: string };

/** One square image from the feature's image model. */
export async function generateImage(feature: string, prompt: string, log: LogEntry): Promise<GeneratedImage> {
  const model = await featureModel(feature, "image");
  return logGeneration({ ...log, prompt, model }, async () => {
    const result = await openai().images.generate({ model, prompt, n: 1, size: "1024x1024" });
    const item = result.data?.[0];
    if (item?.b64_json) return { bytes: new Uint8Array(Buffer.from(item.b64_json, "base64")), base64: item.b64_json };
    if (item?.url) {
      const bytes = new Uint8Array(await (await fetch(item.url)).arrayBuffer());
      return { bytes, base64: Buffer.from(bytes).toString("base64") };
    }
    throw aiFailed("No image came back from the model.");
  });
}

/** The embedding of `text`, or null when the call fails (callers fall back to exact matching). */
export async function embed(text: string): Promise<number[] | null> {
  try {
    const result = await openai().embeddings.create({ model: EMBEDDING_MODEL, input: text });
    return result.data[0]?.embedding ?? null;
  } catch (error) {
    console.warn("[recipes] embedding failed", error);
    return null;
  }
}

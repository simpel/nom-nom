import type { FeatureKind } from './features'

/** A model from OpenAI's model list (GET /v1/models): only its id is useful. */
export type OpenAIModel = { id: string }

/**
 * Which kind of feature an OpenAI model id can serve, from its name (the list
 * carries no type): image generators, chat models, or null for everything else
 * (embeddings, audio, moderation, legacy completions).
 */
export function modelKind(id: string): FeatureKind | null {
  if (/^(gpt-image|dall-e|chatgpt-image)/.test(id)) return 'image'
  if (/(embedding|tts|whisper|transcribe|audio|realtime|moderation|search|babbage|davinci|instruct|codex|computer-use|sora)/.test(id)) return null
  if (/^(gpt-|o\d|chatgpt-)/.test(id)) return 'text'
  return null
}

// Chat models without image input, hidden from features that send photos.
const NO_VISION = /^gpt-3\.5/

/**
 * A dropdown of the OpenAI models a feature can use. `fallbackLabel` adds a first
 * "use the default" option (saved as no model); without it a model is required.
 */
export default function ModelSelect({
  name,
  kind,
  needsVision,
  value,
  models,
  fallbackLabel,
}: {
  name: string
  kind: FeatureKind
  needsVision?: boolean
  value: string
  models: OpenAIModel[]
  fallbackLabel?: string
}) {
  const usable = models.filter(m => modelKind(m.id) === kind && !(needsVision && NO_VISION.test(m.id)))

  return (
    <select
      name={name}
      defaultValue={value}
      required={!fallbackLabel}
      className="block w-full rounded-md border-0 py-1.5 pl-3 pr-10 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-black sm:text-sm sm:leading-6"
    >
      {fallbackLabel
        ? <option value="">{fallbackLabel}</option>
        : <option value="" disabled>Select a model</option>}

      {usable.map(model => (
        <option key={model.id} value={model.id}>{model.id}</option>
      ))}

      {/* Keep a saved model selectable even when OpenAI no longer lists it */}
      {value && !usable.some(m => m.id === value) && (
        <optgroup label="CURRENT (not in OpenAI's list)">
          <option value={value}>{value}</option>
        </optgroup>
      )}
    </select>
  )
}

import { prisma } from '@nom-nom/db'
import { requireAdmin } from '@/lib/admin-auth'
import { listModels } from '@/server/admin/ai'
import AiConfigForm from './AiConfigForm'
import type { OpenAIModel } from './ModelSelect'

export const dynamic = 'force-dynamic'

/** OpenAI's model list, or why it is missing. */
async function getAvailableModels(): Promise<{ models: OpenAIModel[]; note: string | null }> {
  try {
    const ids = await listModels()
    if (ids === null) return { models: [], note: 'OPENAI_API_KEY is not set, so the model list cannot be loaded; only saved models are shown.' }
    return { models: ids.map(id => ({ id })), note: null }
  } catch (error) {
    console.error('Error fetching OpenAI models:', error)
    return { models: [], note: 'Could not load the model list from OpenAI; only saved models are shown.' }
  }
}

export default async function AiConfigPage() {
  await requireAdmin()
  // 1. Current configs, in the row shape the form reads
  const configs = (await prisma.aiFeatureConfig.findMany()).map(c => ({
    feature_id: c.featureId,
    model_name: c.modelName,
    updated_at: c.updatedAt.toISOString(),
  }))

  // 2. The models the OpenAI key can use
  const { models: availableModels, note } = await getAvailableModels()

  return (
    <div className="max-w-6xl mx-auto px-8 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 tracking-tight">AI Configuration</h1>
        <p className="mt-2 text-lg text-gray-500">
          Map specific AI models to app features.
        </p>
      </div>

      {note && (
        <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {note}
        </div>
      )}

      <AiConfigForm 
        availableModels={availableModels} 
        currentConfigs={configs} 
      />
    </div>
  )
}

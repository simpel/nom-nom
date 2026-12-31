'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { setAiRecipeLimitAction } from '../../actions'

/** Limits this user to one AI recipe (a recipe read from photos) a day. */
export default function AiRecipeLimitCard({ userId, limited, usedToday }: { userId: string; limited: boolean; usedToday: boolean }) {
  const [isPending, startTransition] = useTransition()

  const toggle = () =>
    startTransition(async () => {
      try {
        await setAiRecipeLimitAction(userId, !limited)
        toast.success(limited ? 'Limit removed' : 'Limited to one AI recipe a day')
      } catch {
        toast.error('Could not change the limit')
      }
    })

  return (
    <div className="bg-white p-6 rounded-lg shadow-sm border flex justify-between items-center gap-6">
      <div>
        <h2 className="text-xl font-semibold" id="ai-recipe-limit">One AI recipe per day</h2>
        <p className="text-sm text-gray-500 mt-1">
          Limits scanning recipes from photos. Resets at midnight UTC; failed scans don&apos;t count.
        </p>
        {limited && (
          <p className="text-sm font-medium text-gray-700 mt-1">{usedToday ? 'Used today' : 'Not used today'}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={limited}
        aria-labelledby="ai-recipe-limit"
        disabled={isPending}
        onClick={toggle}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${limited ? 'bg-black' : 'bg-gray-400'}`}
      >
        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform ${limited ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}

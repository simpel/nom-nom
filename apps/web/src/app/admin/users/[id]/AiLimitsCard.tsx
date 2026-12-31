'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { setAiLimitAction } from '../../actions'

type Limit = { limited: boolean; usedToday: boolean }

/** One-a-day limits on this user's AI recipes (scans) and AI photos. */
export default function AiLimitsCard({ userId, recipe, photo }: { userId: string; recipe: Limit; photo: Limit }) {
  return (
    <div className="bg-white p-6 rounded-lg shadow-sm border space-y-4">
      <div>
        <h2 className="text-xl font-semibold">AI limits</h2>
        <p className="text-sm text-gray-500 mt-1">Reset at midnight UTC; failed attempts don&apos;t count.</p>
      </div>
      <LimitRow userId={userId} kind="recipe" title="One AI recipe per day" note="Scanning recipes from photos." {...recipe} />
      <LimitRow userId={userId} kind="photo" title="One AI photo per day" note="Generated recipe and meal photos, counted together." {...photo} />
    </div>
  )
}

function LimitRow({ userId, kind, title, note, limited, usedToday }: Limit & {
  userId: string; kind: 'recipe' | 'photo'; title: string; note: string
}) {
  const [isPending, startTransition] = useTransition()

  const toggle = () =>
    startTransition(async () => {
      try {
        await setAiLimitAction(userId, kind, !limited)
        toast.success(limited ? 'Limit removed' : 'Limit turned on')
      } catch {
        toast.error('Could not change the limit')
      }
    })

  return (
    <div className="flex justify-between items-center gap-6 border-t pt-4">
      <div>
        <h3 className="font-medium" id={`ai-limit-${kind}`}>{title}</h3>
        <p className="text-sm text-gray-500">
          {note}
          {limited && <span className="font-medium text-gray-700"> {usedToday ? 'Used today.' : 'Not used today.'}</span>}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={limited}
        aria-labelledby={`ai-limit-${kind}`}
        disabled={isPending}
        onClick={toggle}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${limited ? 'bg-black' : 'bg-gray-400'}`}
      >
        <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform ${limited ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import type { DevUser } from '@/server/dev/sign-in'

/**
 * Bottom-right login switcher for local development: signs in as a seeded test
 * user without a code. An admin lands on /admin. The root layout renders it only
 * when `devSignInEnabled()`.
 */
export function DevSwitcher() {
  const [open, setOpen] = useState(false)
  const [users, setUsers] = useState<DevUser[] | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = async () => {
    setOpen(!open)
    if (open) return
    setError(null)
    try {
      const [list, session] = await Promise.all([fetch('/api/dev/sign-in'), authClient.getSession()])
      if (!list.ok) throw new Error()
      setUsers(await list.json())
      setCurrent(session.data?.user.email ?? null)
    } catch {
      setError('Could not load the test users. Is the database running (pnpm db:up)?')
    }
  }

  const signIn = async (user: DevUser) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/dev/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: user.email }),
      })
      if (!res.ok) throw new Error()
      if (user.role === 'admin') window.location.href = '/admin'
      else window.location.reload()
    } catch {
      setError(`Could not sign in as ${user.name}. The dev server log says why.`)
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    await authClient.signOut()
    window.location.reload()
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2 font-sans text-sm text-slate-900">
      {open && (
        // design-lint:allow a menu floating over the page
        <div id="dev-switcher" className="w-72 border border-slate-200 bg-white shadow-lg">
          <p className="border-b border-slate-200 px-3 py-2 text-slate-600">
            {current ? `Signed in as ${current}` : 'Not signed in'}
          </p>
          {error && <p role="alert" className="px-3 py-2 text-red-600">{error}</p>}
          {!users && !error && <p className="px-3 py-2 text-slate-600">Loading…</p>}
          {users?.length === 0 && <p className="px-3 py-2 text-slate-600">No test users yet. Run pnpm db:seed:dev.</p>}
          <ul className="max-h-80 overflow-y-auto">
            {users?.map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  disabled={busy}
                  aria-current={user.email === current || undefined}
                  onClick={() => signIn(user)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-100 focus-visible:bg-slate-100 disabled:opacity-50 aria-[current]:font-semibold"
                >
                  <span className="truncate">{user.name}</span>
                  {user.role === 'admin' && <span className="text-xs text-slate-600">Opens /admin</span>}
                </button>
              </li>
            ))}
          </ul>
          {current && (
            <button
              type="button"
              disabled={busy}
              onClick={signOut}
              className="w-full border-t border-slate-200 px-3 py-2 text-left hover:bg-slate-100 focus-visible:bg-slate-100 disabled:opacity-50"
            >
              Sign out
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="dev-switcher"
        onClick={toggle}
        // design-lint:allow a button floating over the page
        className="bg-slate-900 px-3 py-2 font-medium text-white shadow-lg hover:bg-black"
      >
        Dev login
      </button>
    </div>
  )
}

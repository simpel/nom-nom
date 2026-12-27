import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { auth } from '@/lib/auth'

// The admin navbar's sign-out form posts here.
export async function POST(req: Request) {
  const response = await auth.api.signOut({ headers: await headers(), asResponse: true })

  revalidatePath('/', 'layout')
  const redirect = NextResponse.redirect(new URL('/admin/login', req.url), { status: 302 })
  // Carry Better Auth's cookie-clearing headers onto the redirect.
  for (const cookie of response.headers.getSetCookie()) redirect.headers.append('set-cookie', cookie)
  return redirect
}

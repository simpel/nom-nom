'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Admins sign in with an emailed 6-digit code (Better Auth email OTP). Only
// accounts with role `admin` (ADMIN_EMAILS) get past /admin; anyone else is
// sent back here.
export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'error' | 'success', text: string } | null>(null)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setLoading(true)

    try {
      if (step === 'email') {
        const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'sign-in' })
        if (error) {
          setMessage({ type: 'error', text: error.message ?? 'Could not send a code.' })
        } else {
          setStep('code')
          setMessage({ type: 'success', text: `We sent a code to ${email}.` })
        }
      } else {
        const { error } = await authClient.signIn.emailOtp({ email, otp: code })
        if (error) {
          setMessage({ type: 'error', text: error.message ?? 'That code did not work.' })
        } else {
          window.location.href = '/admin'
        }
      }
    } catch (e: unknown) {
      setMessage({ type: 'error', text: e instanceof Error ? e.message : 'An unexpected error occurred.' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F7F7F7] p-4">
      <main className="w-full max-w-sm flex flex-col items-center gap-6">

        {/* Brand Header */}
        <div className="flex flex-col items-center gap-4 text-center">
          <img
            src="/icon.png"
            alt="Nom Nom"
            className="w-20 h-20 rounded-2xl object-cover shadow-sm border border-black/5"
          />
          <h1 className="font-serif text-[2rem] leading-none tracking-tight text-slate-900">
            Admin Access
          </h1>
        </div>

        {/* Form Card */}
        <div className="w-full bg-white border border-slate-200 shadow-sm flex flex-col">
          <div className="p-6 pb-2">
            <p className="text-[15px] leading-relaxed text-slate-600 mb-4">
              {step === 'email' ? 'Enter your email and we will send you a code.' : 'Enter the 6-digit code from the email.'}
            </p>
            {message && (
              <p className={`text-[15px] text-center font-medium mb-4 ${message.type === 'error' ? 'text-red-500' : 'text-green-600'}`}>
                {message.text}
              </p>
            )}
          </div>

          <form onSubmit={handleLogin} className="flex flex-col">
            <div className="flex flex-col gap-4 p-6 pt-0">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={step === 'code'}
                  required
                  placeholder="you@nomnom.casa"
                  className="h-10 text-[15px]"
                />
              </div>
              
              {step === 'code' && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="code">Code</Label>
                  <Input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    className="h-10 text-[15px]"
                  />
                </div>
              )}
            </div>
            
            <div className="border-t border-slate-200 p-4">
              <Button
                type="submit"
                className="w-full h-[46px] rounded-none bg-[#1A1A1A] hover:bg-black text-white font-medium text-[15px] border-0"
                disabled={loading}
              >
                {loading ? 'One moment…' : step === 'email' ? 'Email me a code' : 'Log in'}
              </Button>
            </div>
          </form>
        </div>

      </main>
    </div>
  )
}

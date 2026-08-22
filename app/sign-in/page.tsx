import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth, signIn } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams
  const session = await auth()
  if (session?.user) redirect('/workspaces')

  async function sendLink(formData: FormData) {
    'use server'
    const email = String(formData.get('email') ?? '').trim()
    if (!email) return
    await signIn('email', { email, redirectTo: '/workspaces' })
  }

  return (
    <main className="auth-shell">
      <section className="panel auth-card">
        <div className="eyebrow">TrustDesk AI</div>
        <h1>Sign in</h1>
        {sent ? (
          <p className="notice" role="status">
            Check your email for a sign-in link. It expires in 24 hours.
          </p>
        ) : (
          <>
            <p className="lede">
              We email you a single-use sign-in link. No password to store, lose, or leak.
            </p>
            <form action={sendLink} className="auth-form">
              <label htmlFor="email">Work email</label>
              <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@company.com" />
              <button type="submit">Email me a sign-in link</button>
            </form>
          </>
        )}
        <p className="notice">
          <Link href="/">Back to the overview</Link>
        </p>
      </section>
    </main>
  )
}

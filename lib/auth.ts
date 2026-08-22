import { DrizzleAdapter } from '@auth/drizzle-adapter'
import NextAuth, { type NextAuthConfig } from 'next-auth'
import type { EmailConfig } from 'next-auth/providers'
import { getDb } from './db/client'
import { accounts, sessions, users, verificationTokens } from './db/schema'

/**
 * Magic-link sign-in. Delivery is pluggable so local development needs no mail service,
 * but the token flow is identical in every environment — there is no development bypass
 * that skips verification.
 */
async function sendVerificationRequest({ identifier, url }: { identifier: string; url: string }) {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM ?? 'TrustDesk <login@trustdesk.local>'

  if (!apiKey) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RESEND_API_KEY is required to send sign-in links in production.')
    }
    // Same signed token, different delivery channel.
    console.info(`\n[TrustDesk] Sign-in link for ${identifier}:\n${url}\n`)
    return
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: identifier,
      subject: 'Your TrustDesk sign-in link',
      text: `Sign in to TrustDesk:\n\n${url}\n\nThis link expires in 24 hours. If you did not request it, ignore this email.`,
    }),
  })

  if (!response.ok) {
    throw new Error(`Failed to send sign-in email (${response.status}).`)
  }
}

const emailProvider: EmailConfig = {
  id: 'email',
  type: 'email',
  name: 'Email',
  from: process.env.EMAIL_FROM ?? 'TrustDesk <login@trustdesk.local>',
  maxAge: 24 * 60 * 60,
  options: {},
  sendVerificationRequest,
}

export function buildAuthConfig(): NextAuthConfig {
  return {
    adapter: DrizzleAdapter(getDb(), {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    providers: [emailProvider],
    session: { strategy: 'database', maxAge: 30 * 24 * 60 * 60 },
    pages: { signIn: '/sign-in', verifyRequest: '/sign-in?sent=1' },
    callbacks: {
      session({ session, user }) {
        if (session.user) session.user.id = user.id
        return session
      },
    },
    trustHost: true,
  }
}

/**
 * Built per request rather than at module load. `next build` imports every route to collect
 * metadata, and a build must not require a live DATABASE_URL or AUTH_SECRET to succeed.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(() => buildAuthConfig())

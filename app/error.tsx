'use client'

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const misconfigured = error.message.includes('Invalid server environment')

  return (
    <main className="auth-shell">
      <section className="panel auth-card">
        <div className="eyebrow">TrustDesk AI</div>
        <h1>{misconfigured ? 'This deployment is not configured' : 'Something went wrong'}</h1>
        <p className="lede">
          {misconfigured
            ? 'The server is missing required environment variables. Set DATABASE_URL and AUTH_SECRET, then restart.'
            : 'The page failed to load. If this keeps happening, contact your workspace administrator.'}
        </p>
        {error.digest && <p className="notice">Reference: {error.digest}</p>}
        <button type="button" onClick={reset}>Try again</button>
      </section>
    </main>
  )
}

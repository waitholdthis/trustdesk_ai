import Link from 'next/link'
import { auth } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const plan: [string, string][] = [
  ['Days 1–3', 'Ship MVP + landing page + 10-question demo packet. Build one irresistible offer: "we finish your next enterprise security questionnaire in 24 hours."'],
  ['Days 4–10', 'Outbound 500 funded B2B SaaS companies hiring security/sales-engineering roles. Target founders, heads of sales, security, and revenue ops.'],
  ['Days 11–17', 'Run paid pilots at $2k–$5k each. Turn every pilot questionnaire into reusable evidence templates and objection-proof demos.'],
  ['Days 18–24', 'Convert pilots to $18k–$60k annual contracts with implementation, answer vault, trust-center packet, and AI governance add-on.'],
  ['Days 25–30', 'Partner with SOC 2 auditors, fractional CISOs, and sales-engineering consultants. Stack distribution instead of relying on ads.'],
]

/**
 * The marketing page must render even when the database is unreachable — a public landing
 * page going down with the database would take the top of the funnel with it.
 */
async function isSignedIn(): Promise<boolean> {
  try {
    return Boolean((await auth())?.user)
  } catch {
    return false
  }
}

export default async function LandingPage() {
  const signedIn = await isSignedIn()

  return (
    <main>
      <section className="hero-panel">
        <div className="eyebrow">TrustDesk AI · Revenue security autopilot</div>
        <div className="hero-grid">
          <div>
            <h1>Win enterprise deals before the security questionnaire kills momentum.</h1>
            <p className="lede">
              Paste any vendor security questionnaire. TrustDesk maps every question to approved evidence,
              drafts answers that cite the exact evidence text, shows what the evidence does not cover,
              scores AI vendor risk, and holds every answer behind reviewer sign-off.
            </p>
            <div className="cta-row">
              <Link href={signedIn ? '/workspaces' : '/sign-in'} className="primary">
                {signedIn ? 'Open your workspaces' : 'Start a workspace'}
              </Link>
              <Link href="#how" className="secondary">How the drafting works</Link>
            </div>
          </div>
          <div className="deal-card" aria-label="Commercial model">
            <span>High-ticket wedge</span>
            <strong>$18k–$60k ACV</strong>
            <p>Sell to B2B SaaS teams losing enterprise deals to questionnaires, trust-center gaps, and evidence chaos.</p>
            <ul>
              <li>2-hour implementation workshop</li>
              <li>Evidence vault + answer automation</li>
              <li>Expansion into GRC + AI governance</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="market-strip">
        <div><strong>Buyer</strong><span>Sales engineering, security, legal, founders</span></div>
        <div><strong>Pain</strong><span>Questionnaires stall revenue and burn expert hours</span></div>
        <div><strong>Urgency</strong><span>AI governance and vendor risk scrutiny are rising</span></div>
        <div><strong>Close path</strong><span>Paid pilot: &quot;finish your next questionnaire in 24 hours&quot;</span></div>
      </section>

      <section id="how" className="vault-section">
        <div className="section-heading">
          <span>How it works</span>
          <h2>Answers that cite their evidence, or say they cannot</h2>
          <p>
            Every draft is grounded in your approved evidence library. Claude receives each evidence
            record as a separate citable document and returns citations into the exact text it relied
            on, so a reviewer can verify any sentence against the source.
          </p>
        </div>
        <div className="vault-grid">
          <div className="panel vault-card">
            <h3>What the engine will not do</h3>
            <ul className="plain-list">
              <li>Assert a control your evidence does not state.</li>
              <li>Answer &quot;Yes&quot; on keyword overlap alone.</li>
              <li>Hide the question terms your evidence never addresses.</li>
              <li>Mark anything sendable without a named human approving it.</li>
            </ul>
          </div>
          <div className="panel vault-stats">
            <div><strong>Cited</strong><span>every factual claim</span></div>
            <div><strong>Scored</strong><span>evidence coverage per answer</span></div>
            <div><strong>Gated</strong><span>reviewer sign-off required</span></div>
            <div><strong>Logged</strong><span>append-only audit trail</span></div>
          </div>
        </div>
      </section>

      <section id="plan" className="plan-section">
        <div className="section-heading">
          <span>No-fail means no fantasy</span>
          <h2>The 30-day revenue assault plan</h2>
          <p>There is no honest guarantee of millions in 30 days. The highest-probability path is high-ticket, concierge-assisted SaaS with founder-led selling.</p>
        </div>
        <div className="plan-grid">
          {plan.map(([phase, action]) => (
            <div className="plan-card" key={phase}>
              <strong>{phase}</strong>
              <p>{action}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}

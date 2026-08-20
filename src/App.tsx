import { useMemo, useState } from 'react'
import './App.css'
import { assessAiVendors, buildGovernancePacket, seedAiVendors } from './lib/aiGovernance'
import {
  answerQuestionnaire,
  buildExecutivePacket,
  exportMarkdown,
  sampleQuestionnaire,
  seedEvidence,
  type Evidence,
} from './lib/trustEngine'

function App() {
  const [questionnaire, setQuestionnaire] = useState(sampleQuestionnaire)
  const [evidence, setEvidence] = useState<Evidence[]>(seedEvidence())
  const [newEvidence, setNewEvidence] = useState('')
  const [copied, setCopied] = useState(false)
  const aiAssessments = useMemo(() => assessAiVendors(seedAiVendors), [])
  const governancePacket = useMemo(() => buildGovernancePacket(aiAssessments), [aiAssessments])

  const answers = useMemo(() => answerQuestionnaire(questionnaire, evidence), [questionnaire, evidence])
  const packet = useMemo(() => buildExecutivePacket(answers), [answers])
  const markdown = useMemo(() => exportMarkdown(answers), [answers])

  function addEvidence() {
    const body = newEvidence.trim()
    if (!body) return
    setEvidence((items) => [
      {
        id: `ev-custom-${items.length + 1}`,
        title: body.split('\n')[0].slice(0, 64) || 'Custom evidence',
        source: 'Uploaded note',
        category: detectCategory(body),
        owner: 'Revenue / Security',
        reviewedAt: new Date().toISOString().slice(0, 10),
        body,
      },
      ...items,
    ])
    setNewEvidence('')
  }

  async function copyPacket() {
    await navigator.clipboard.writeText(markdown)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <main>
      <section className="hero-panel">
        <div className="eyebrow">TrustDesk AI · Revenue security autopilot</div>
        <div className="hero-grid">
          <div>
            <h1>Win enterprise deals before the security questionnaire kills momentum.</h1>
            <p className="lede">
              Paste any vendor security questionnaire. TrustDesk maps every question to approved evidence,
              drafts buyer-safe answers, exposes missing proof, and exports a response packet your sales and
              security teams can ship today.
            </p>
            <div className="cta-row">
              <a href="#workspace" className="primary">Run the live cockpit</a>
              <a href="#plan" className="secondary">See the 30-day money plan</a>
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
        <div><strong>Close path</strong><span>Paid pilot: "finish your next questionnaire in 24 hours"</span></div>
      </section>

      <section id="workspace" className="workspace">
        <div className="section-heading">
          <span>Working MVP</span>
          <h2>Security questionnaire response cockpit</h2>
          <p>Local-first now. Backend-ready next. No fake login wall, no dummy workflow.</p>
        </div>

        <div className="cockpit-grid">
          <div className="panel input-panel">
            <label htmlFor="questionnaire">Paste questionnaire</label>
            <textarea
              id="questionnaire"
              value={questionnaire}
              onChange={(event) => setQuestionnaire(event.target.value)}
              aria-label="Questionnaire input"
            />
            <div className="evidence-box">
              <label htmlFor="evidence">Add evidence note</label>
              <textarea
                id="evidence"
                value={newEvidence}
                onChange={(event) => setNewEvidence(event.target.value)}
                placeholder="Example: We maintain a subprocessor register reviewed quarterly with DPAs for all critical vendors."
                aria-label="Evidence input"
              />
              <button type="button" onClick={addEvidence}>Attach approved evidence</button>
            </div>
          </div>

          <div className="panel score-panel">
            <div className="score-ring">
              <span>{packet.avgConfidence}%</span>
              <small>avg confidence</small>
            </div>
            <div className="metrics">
              <div><strong>{answers.length}</strong><span>questions parsed</span></div>
              <div><strong>{packet.ready}</strong><span>ready answers</span></div>
              <div><strong>{packet.blocked}</strong><span>blocked by proof</span></div>
              <div><strong>{evidence.length}</strong><span>evidence cards</span></div>
            </div>
            <button className="export" type="button" onClick={copyPacket}>{copied ? 'Copied packet' : 'Copy response packet'}</button>
          </div>
        </div>

        <div className="answer-list">
          {answers.map((answer) => (
            <article className={`answer ${answer.status}`} key={answer.id}>
              <div className="answer-topline">
                <span>{answer.domain}</span>
                <strong>{answer.confidence}% · {answer.status}</strong>
              </div>
              <h3>{answer.question}</h3>
              <p>{answer.answer}</p>
              <div className="citation-row">
                {answer.citations.map((citation) => (
                  <span key={citation.id}>{citation.title}</span>
                ))}
                {answer.missing.map((missing) => (
                  <span className="missing" key={missing}>{missing}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="governance-section">
        <div className="section-heading">
          <span>Research upgrade</span>
          <h2>AI vendor governance evidence vault</h2>
          <p>
            The delegation research confirmed the stronger expansion wedge: AI-use registers and vendor governance.
            TrustDesk now shows the board-level AI risk packet alongside questionnaire automation.
          </p>
        </div>
        <div className="governance-grid">
          <div className="panel governance-summary">
            <strong>{governancePacket.averageRisk}</strong>
            <span>average AI vendor risk</span>
            <div className="metrics compact">
              <div><strong>{governancePacket.total}</strong><span>AI systems</span></div>
              <div><strong>{governancePacket.euExposed}</strong><span>EU-exposed</span></div>
              <div><strong>{governancePacket.high + governancePacket.critical}</strong><span>high/critical</span></div>
              <div><strong>{governancePacket.missingControls}</strong><span>missing controls</span></div>
            </div>
          </div>
          <div className="vendor-list">
            {aiAssessments.map((vendor) => (
              <article className="vendor-card" key={vendor.id}>
                <div className="answer-topline">
                  <span>{vendor.owner}</span>
                  <strong>{vendor.riskBand} · {vendor.riskScore}</strong>
                </div>
                <h3>{vendor.name}</h3>
                <p>{vendor.useCase}</p>
                <div className="citation-row">
                  {vendor.obligations.slice(0, 2).map((obligation) => (
                    <span key={obligation}>{obligation}</span>
                  ))}
                  {vendor.missingControls.map((control) => (
                    <span className="missing" key={control}>{control}</span>
                  ))}
                </div>
                <p className="next-action">{vendor.nextAction}</p>
              </article>
            ))}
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
          {[
            ['Days 1–3', 'Ship MVP + landing page + 10-question demo packet. Build one irresistible offer: “we finish your next enterprise security questionnaire in 24 hours.”'],
            ['Days 4–10', 'Outbound 500 funded B2B SaaS companies hiring security/sales-engineering roles. Target founders, heads of sales, security, and revenue ops.'],
            ['Days 11–17', 'Run paid pilots at $2k–$5k each. Turn every pilot questionnaire into reusable evidence templates and objection-proof demos.'],
            ['Days 18–24', 'Convert pilots to $18k–$60k annual contracts with implementation, answer vault, trust-center packet, and AI governance add-on.'],
            ['Days 25–30', 'Partner with SOC 2 auditors, fractional CISOs, and sales-engineering consultants. Stack distribution instead of relying on ads.'],
          ].map(([phase, action]) => (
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

function detectCategory(text: string) {
  const lower = text.toLowerCase()
  if (lower.includes('subprocessor') || lower.includes('vendor')) return 'Vendor Risk'
  if (lower.includes('ai') || lower.includes('model')) return 'AI Governance'
  if (lower.includes('backup') || lower.includes('restore')) return 'Business Continuity'
  if (lower.includes('encrypt') || lower.includes('tls')) return 'Encryption'
  if (lower.includes('incident') || lower.includes('breach')) return 'Incident Response'
  if (lower.includes('mfa') || lower.includes('access')) return 'Access Control'
  return 'General Security'
}

export default App

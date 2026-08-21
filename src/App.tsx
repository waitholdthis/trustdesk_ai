import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import './App.css'
import { assessAiVendors, buildGovernancePacket, type AiVendor } from './lib/aiGovernance'
import {
  answerQuestionnaire,
  buildExecutivePacket,
  exportMarkdown,
  type Evidence,
} from './lib/trustEngine'
import {
  createDefaultWorkspace,
  filenameForWorkspace,
  parseWorkspaceJson,
  serializeWorkspace,
  touchWorkspace,
  WORKSPACE_STORAGE_KEY,
  type TrustDeskWorkspace,
} from './lib/workspace'

type VendorForm = {
  name: string
  owner: string
  useCase: string
  dataSensitivity: AiVendor['dataSensitivity']
  euExposure: boolean
  customerImpact: boolean
  hasDpa: boolean
  humanReview: boolean
  trainingOptOut: boolean
}

const emptyVendorForm: VendorForm = {
  name: '',
  owner: 'AI Governance',
  useCase: '',
  dataSensitivity: 'medium',
  euExposure: false,
  customerImpact: false,
  hasDpa: false,
  humanReview: true,
  trainingOptOut: false,
}

function App() {
  const [workspace, setWorkspace] = useState<TrustDeskWorkspace>(() => loadInitialWorkspace())
  const [newEvidence, setNewEvidence] = useState('')
  const [vendorForm, setVendorForm] = useState<VendorForm>(emptyVendorForm)
  const [notice, setNotice] = useState('Workspace ready')
  const [copied, setCopied] = useState(false)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, serializeWorkspace(workspace))
    } catch {
      window.setTimeout(() => {
        setNotice('Browser storage is unavailable. Download the JSON vault before leaving this page.')
      }, 0)
    }
  }, [workspace])

  const aiAssessments = useMemo(() => assessAiVendors(workspace.aiVendors), [workspace.aiVendors])
  const governancePacket = useMemo(() => buildGovernancePacket(aiAssessments), [aiAssessments])
  const answers = useMemo(() => answerQuestionnaire(workspace.questionnaire, workspace.evidence), [workspace.questionnaire, workspace.evidence])
  const packet = useMemo(() => buildExecutivePacket(answers), [answers])
  const markdown = useMemo(
    () => `${exportMarkdown(answers)}\n\n## AI Governance Register\nAverage risk: ${governancePacket.averageRisk}\nHigh/Critical systems: ${governancePacket.high + governancePacket.critical}\nMissing controls: ${governancePacket.missingControls}\n\n${aiAssessments
      .map(
        (vendor) =>
          `### ${vendor.name}\nOwner: ${vendor.owner}\nRisk: ${vendor.riskBand} (${vendor.riskScore})\nUse case: ${vendor.useCase}\nNext action: ${vendor.nextAction}`,
      )
      .join('\n\n')}\n`,
    [aiAssessments, answers, governancePacket],
  )

  function updateWorkspace(patch: Partial<Omit<TrustDeskWorkspace, 'version' | 'updatedAt'>>) {
    setWorkspace((current) =>
      touchWorkspace({
        workspaceName: patch.workspaceName ?? current.workspaceName,
        questionnaire: patch.questionnaire ?? current.questionnaire,
        evidence: patch.evidence ?? current.evidence,
        aiVendors: patch.aiVendors ?? current.aiVendors,
      }),
    )
  }

  function addEvidence() {
    const body = newEvidence.trim()
    if (!body) return
    const evidenceCard: Evidence = {
      id: `ev-custom-${Date.now()}`,
      title: body.split('\n')[0].slice(0, 64) || 'Custom evidence',
      source: 'Uploaded note',
      category: detectCategory(body),
      owner: 'Revenue / Security',
      reviewedAt: new Date().toISOString().slice(0, 10),
      body,
    }
    updateWorkspace({ evidence: [evidenceCard, ...workspace.evidence] })
    setNewEvidence('')
    setNotice(`Attached evidence: ${evidenceCard.title}`)
  }

  function removeEvidence(id: string) {
    updateWorkspace({ evidence: workspace.evidence.filter((entry) => entry.id !== id) })
    setNotice('Evidence removed from this local workspace')
  }

  function addVendor() {
    const name = vendorForm.name.trim()
    const useCase = vendorForm.useCase.trim()
    if (!name || !useCase) {
      setNotice('AI system name and use case are required')
      return
    }
    const vendor: AiVendor = {
      id: `ai-custom-${Date.now()}`,
      name,
      owner: vendorForm.owner.trim() || 'AI Governance',
      useCase,
      dataSensitivity: vendorForm.dataSensitivity,
      euExposure: vendorForm.euExposure,
      customerImpact: vendorForm.customerImpact,
      hasDpa: vendorForm.hasDpa,
      humanReview: vendorForm.humanReview,
      trainingOptOut: vendorForm.trainingOptOut,
      evidenceIds: workspace.evidence.filter((entry) => entry.category === 'AI Governance').slice(0, 3).map((entry) => entry.id),
    }
    updateWorkspace({ aiVendors: [vendor, ...workspace.aiVendors] })
    setVendorForm(emptyVendorForm)
    setNotice(`Added AI system: ${vendor.name}`)
  }

  function removeVendor(id: string) {
    updateWorkspace({ aiVendors: workspace.aiVendors.filter((vendor) => vendor.id !== id) })
    setNotice('AI system removed from register')
  }

  async function copyPacket() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
      setNotice('Response packet copied to clipboard')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      downloadFile(markdown, filenameForWorkspace(workspace, 'md'), 'text/markdown')
      setNotice('Clipboard unavailable. Markdown packet downloaded instead.')
    }
  }

  function downloadWorkspace() {
    downloadFile(serializeWorkspace(workspace), filenameForWorkspace(workspace, 'json'), 'application/json')
    setNotice('Portable JSON workspace downloaded')
  }

  function downloadMarkdown() {
    downloadFile(markdown, filenameForWorkspace(workspace, 'md'), 'text/markdown')
    setNotice('Executive markdown packet downloaded')
  }

  async function importWorkspace(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      if (file.size > 1_000_000) {
        throw new Error('Import failed: workspace JSON must be under 1 MB for browser performance.')
      }
      const raw = await file.text()
      const result = parseWorkspaceJson(raw)
      setWorkspace(result.workspace)
      setNotice(result.warnings.length ? `Imported with ${result.warnings.length} warning(s): ${result.warnings[0]}` : 'Workspace imported successfully')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Workspace import failed')
    } finally {
      event.target.value = ''
    }
  }

  function resetWorkspace() {
    setWorkspace(createDefaultWorkspace())
    setNewEvidence('')
    setVendorForm(emptyVendorForm)
    setNotice('Demo workspace reset')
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
              drafts buyer-safe answers, exposes missing proof, scores AI vendor risk, and exports a response
              packet your sales and security teams can ship today.
            </p>
            <div className="cta-row">
              <a href="#workspace" className="primary">Run the live cockpit</a>
              <a href="#vault" className="secondary">Use the portable vault</a>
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

      <section id="vault" className="vault-section">
        <div className="section-heading">
          <span>Production leap</span>
          <h2>Portable local workspace vault</h2>
          <p>
            TrustDesk now saves locally in the browser, imports/exports a validated JSON vault, and produces a
            markdown packet. No backend required to run a real pilot, no sensitive evidence sent to a server.
          </p>
        </div>
        <div className="vault-grid">
          <div className="panel vault-card">
            <label htmlFor="workspace-name">Workspace / buyer review</label>
            <input
              id="workspace-name"
              value={workspace.workspaceName}
              onChange={(event) => updateWorkspace({ workspaceName: event.target.value })}
              aria-label="Workspace name"
            />
            <div className="vault-actions">
              <button type="button" onClick={downloadWorkspace}>Download JSON vault</button>
              <button type="button" onClick={downloadMarkdown}>Download packet</button>
              <button type="button" className="secondary-button" onClick={() => importInputRef.current?.click()}>Import vault</button>
              <button type="button" className="danger-button" onClick={resetWorkspace}>Reset demo</button>
            </div>
            <input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={importWorkspace} />
            <p className="notice" role="status">{notice}</p>
          </div>
          <div className="panel vault-stats">
            <div><strong>{workspace.evidence.length}</strong><span>evidence records</span></div>
            <div><strong>{workspace.aiVendors.length}</strong><span>AI systems</span></div>
            <div><strong>{packet.domains.length}</strong><span>domains covered</span></div>
            <div><strong>{new Date(workspace.updatedAt).toLocaleDateString()}</strong><span>last saved</span></div>
          </div>
        </div>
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
              value={workspace.questionnaire}
              onChange={(event) => updateWorkspace({ questionnaire: event.target.value })}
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
              <div><strong>{workspace.evidence.length}</strong><span>evidence cards</span></div>
            </div>
            <button className="export" type="button" onClick={copyPacket}>{copied ? 'Copied packet' : 'Copy response packet'}</button>
          </div>
        </div>

        <div className="evidence-library" aria-label="Evidence library">
          {workspace.evidence.slice(0, 8).map((entry) => (
            <article className="mini-card" key={entry.id}>
              <div><strong>{entry.title}</strong><span>{entry.category} · {entry.source}</span></div>
              <button type="button" className="ghost-button" onClick={() => removeEvidence(entry.id)}>Remove</button>
            </article>
          ))}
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
          <span>AI governance register</span>
          <h2>Vendor risk cockpit with editable systems</h2>
          <p>
            Add real AI systems used by the company, score them for customer impact and AI-governance exposure,
            then export the full register in the TrustDesk packet.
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
            <div className="panel vendor-form">
              <h3>Add AI system</h3>
              <div className="form-grid">
                <input value={vendorForm.name} onChange={(event) => setVendorForm({ ...vendorForm, name: event.target.value })} placeholder="System name" aria-label="AI system name" />
                <input value={vendorForm.owner} onChange={(event) => setVendorForm({ ...vendorForm, owner: event.target.value })} placeholder="Owner" aria-label="AI system owner" />
                <textarea value={vendorForm.useCase} onChange={(event) => setVendorForm({ ...vendorForm, useCase: event.target.value })} placeholder="Use case and data flow" aria-label="AI system use case" />
                <select value={vendorForm.dataSensitivity} onChange={(event) => setVendorForm({ ...vendorForm, dataSensitivity: event.target.value as AiVendor['dataSensitivity'] })} aria-label="Data sensitivity">
                  <option value="low">Low data sensitivity</option>
                  <option value="medium">Medium data sensitivity</option>
                  <option value="high">High data sensitivity</option>
                </select>
              </div>
              <div className="check-grid">
                <label><input type="checkbox" checked={vendorForm.euExposure} onChange={(event) => setVendorForm({ ...vendorForm, euExposure: event.target.checked })} /> EU exposure</label>
                <label><input type="checkbox" checked={vendorForm.customerImpact} onChange={(event) => setVendorForm({ ...vendorForm, customerImpact: event.target.checked })} /> Customer impact</label>
                <label><input type="checkbox" checked={vendorForm.hasDpa} onChange={(event) => setVendorForm({ ...vendorForm, hasDpa: event.target.checked })} /> DPA attached</label>
                <label><input type="checkbox" checked={vendorForm.humanReview} onChange={(event) => setVendorForm({ ...vendorForm, humanReview: event.target.checked })} /> Human review</label>
                <label><input type="checkbox" checked={vendorForm.trainingOptOut} onChange={(event) => setVendorForm({ ...vendorForm, trainingOptOut: event.target.checked })} /> Training opt-out</label>
              </div>
              <button type="button" onClick={addVendor}>Add to AI register</button>
            </div>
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
                <button type="button" className="ghost-button" onClick={() => removeVendor(vendor.id)}>Remove system</button>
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

function loadInitialWorkspace(): TrustDeskWorkspace {
  try {
    const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)
    if (stored) return parseWorkspaceJson(stored).workspace
  } catch {
    window.localStorage.removeItem(WORKSPACE_STORAGE_KEY)
  }
  return createDefaultWorkspace()
}

function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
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

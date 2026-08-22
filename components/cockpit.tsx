'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { assessAiVendors, buildGovernancePacket } from '@/lib/aiGovernance'
import type { AiVendorRow, AnswerRow, EvidenceRow, WorkspaceRow } from '@/lib/db/schema'

const QUESTIONNAIRE_DEBOUNCE_MS = 600

type CockpitProps = {
  workspace: WorkspaceRow
  initialEvidence: EvidenceRow[]
  initialVendors: AiVendorRow[]
  initialAnswers: AnswerRow[]
  aiEnabled: boolean
  canEdit: boolean
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new Error(payload.error ?? `Request failed (${response.status})`)
  return payload
}

export default function Cockpit({
  workspace,
  initialEvidence,
  initialVendors,
  initialAnswers,
  aiEnabled,
  canEdit,
}: CockpitProps) {
  const [questionnaire, setQuestionnaire] = useState(workspace.questionnaire)
  const [evidence, setEvidence] = useState(initialEvidence)
  const [vendors, setVendors] = useState(initialVendors)
  const [answers, setAnswers] = useState(initialAnswers)
  const [notice, setNotice] = useState('Workspace loaded')
  const [busy, setBusy] = useState(false)
  const [newEvidence, setNewEvidence] = useState('')
  const savedQuestionnaire = useRef(workspace.questionnaire)

  const assessments = useMemo(
    () =>
      assessAiVendors(
        vendors.map((vendor) => ({
          id: vendor.id,
          name: vendor.name,
          owner: vendor.owner,
          useCase: vendor.useCase,
          dataSensitivity: vendor.dataSensitivity,
          euExposure: vendor.euExposure,
          customerImpact: vendor.customerImpact,
          hasDpa: vendor.hasDpa,
          humanReview: vendor.humanReview,
          trainingOptOut: vendor.trainingOptOut,
          evidenceIds: vendor.evidenceIds,
        })),
      ),
    [vendors],
  )
  const governance = useMemo(() => buildGovernancePacket(assessments), [assessments])

  const stats = useMemo(() => {
    const approved = answers.filter((answer) => answer.approval === 'approved').length
    const blocked = answers.filter((answer) => answer.status === 'blocked').length
    const coverage = answers.length
      ? Math.round(answers.reduce((sum, answer) => sum + answer.coverage, 0) / answers.length)
      : 0
    return { approved, blocked, coverage }
  }, [answers])

  // Autosave the questionnaire, but never fire a request for text already on the server.
  useEffect(() => {
    if (!canEdit || questionnaire === savedQuestionnaire.current) return
    const timer = window.setTimeout(async () => {
      try {
        await api(`/api/workspaces/${workspace.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ questionnaire }),
        })
        savedQuestionnaire.current = questionnaire
        setNotice('Questionnaire saved')
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'Save failed')
      }
    }, QUESTIONNAIRE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [questionnaire, workspace.id, canEdit])

  const run = useCallback(async (label: string, action: () => Promise<string>) => {
    setBusy(true)
    setNotice(label)
    try {
      setNotice(await action())
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }, [])

  function addEvidence() {
    const body = newEvidence.trim()
    if (!body) return
    void run('Attaching evidence…', async () => {
      const { evidence: created } = await api<{ evidence: EvidenceRow }>(
        `/api/workspaces/${workspace.id}/evidence`,
        { method: 'POST', body: JSON.stringify({ body }) },
      )
      setEvidence((current) => [created, ...current])
      setNewEvidence('')
      return `Attached evidence: ${created.title}`
    })
  }

  function removeEvidence(id: string) {
    void run('Removing evidence…', async () => {
      await api(`/api/workspaces/${workspace.id}/evidence/${id}`, { method: 'DELETE' })
      setEvidence((current) => current.filter((entry) => entry.id !== id))
      return 'Evidence removed'
    })
  }

  function removeVendor(id: string) {
    void run('Removing AI system…', async () => {
      await api(`/api/workspaces/${workspace.id}/vendors/${id}`, { method: 'DELETE' })
      setVendors((current) => current.filter((vendor) => vendor.id !== id))
      return 'AI system removed'
    })
  }

  function draft(engine: 'deterministic' | 'claude') {
    void run(engine === 'claude' ? 'Drafting with Claude…' : 'Drafting…', async () => {
      const result = await api<{ answers: AnswerRow[]; engine: string }>(
        `/api/workspaces/${workspace.id}/draft`,
        { method: 'POST', body: JSON.stringify({ engine }) },
      )
      setAnswers(result.answers)
      return `Drafted ${result.answers.length} answer(s) with the ${result.engine} engine. Every answer needs sign-off.`
    })
  }

  function setApproval(answerId: string, approval: 'approved' | 'rejected' | 'draft') {
    void run('Recording decision…', async () => {
      const { answer } = await api<{ answer: AnswerRow }>(`/api/answers/${answerId}/approval`, {
        method: 'POST',
        body: JSON.stringify({ approval }),
      })
      setAnswers((current) => current.map((row) => (row.id === answer.id ? answer : row)))
      return `Answer marked ${approval}`
    })
  }

  return (
    <div className="cockpit">
      <div className="cockpit-grid">
        <div className="panel input-panel">
          <label htmlFor="questionnaire">Paste questionnaire</label>
          <textarea
            id="questionnaire"
            value={questionnaire}
            onChange={(event) => setQuestionnaire(event.target.value)}
            aria-label="Questionnaire input"
            disabled={!canEdit}
          />
          <div className="evidence-box">
            <label htmlFor="evidence">Add evidence note</label>
            <textarea
              id="evidence"
              value={newEvidence}
              onChange={(event) => setNewEvidence(event.target.value)}
              placeholder="Example: We maintain a subprocessor register reviewed quarterly with DPAs for all critical vendors."
              aria-label="Evidence input"
              disabled={!canEdit}
            />
            <button type="button" onClick={addEvidence} disabled={!canEdit || busy}>
              Attach approved evidence
            </button>
          </div>
        </div>

        <div className="panel score-panel">
          <div className="score-ring">
            <span>{stats.coverage}%</span>
            <small>avg evidence coverage</small>
          </div>
          <div className="metrics">
            <div><strong>{answers.length}</strong><span>answers drafted</span></div>
            <div><strong>{stats.approved}</strong><span>approved to send</span></div>
            <div><strong>{stats.blocked}</strong><span>blocked by proof</span></div>
            <div><strong>{evidence.length}</strong><span>evidence records</span></div>
          </div>
          <button className="export" type="button" onClick={() => draft('deterministic')} disabled={!canEdit || busy}>
            Draft from evidence
          </button>
          <button
            className="export secondary-button"
            type="button"
            onClick={() => draft('claude')}
            disabled={!canEdit || busy || !aiEnabled}
            title={aiEnabled ? undefined : 'Set ANTHROPIC_API_KEY to enable Claude drafting'}
          >
            {aiEnabled ? 'Draft with Claude (cited)' : 'Claude drafting not configured'}
          </button>
          <p className="notice" role="status">{notice}</p>
        </div>
      </div>

      <div className="evidence-library" aria-label="Evidence library">
        <h3 className="library-heading">Evidence library ({evidence.length})</h3>
        <div className="evidence-scroll">
          {evidence.length === 0 && (
            <p className="empty-state">No evidence attached. Every answer will be blocked until you add approved proof.</p>
          )}
          {evidence.map((entry) => (
            <article className="mini-card" key={entry.id}>
              <div><strong>{entry.title}</strong><span>{entry.category} · {entry.source}</span></div>
              <button type="button" className="ghost-button" onClick={() => removeEvidence(entry.id)} disabled={!canEdit || busy}>
                Remove
              </button>
            </article>
          ))}
        </div>
      </div>

      <div className="answer-list">
        {answers.length === 0 && (
          <p className="empty-state">No answers drafted yet. Paste a questionnaire and draft from your evidence.</p>
        )}
        {answers.map((answer) => (
          <article className={`answer ${answer.status}`} key={answer.id}>
            <div className="answer-topline">
              <span>{answer.domain} · {answer.source}</span>
              <strong>{answer.coverage}% covered · {answer.approval}</strong>
            </div>
            <h3>{answer.question}</h3>
            <p>{answer.body}</p>
            <div className="citation-row">
              {answer.citations.map((citation, index) => (
                <span key={`${citation.evidenceId ?? 'none'}-${index}`} title={citation.quote}>
                  {citation.title}
                </span>
              ))}
              {answer.unsupported.map((term) => (
                <span className="unsupported" key={term}>not in evidence: {term}</span>
              ))}
            </div>
            {answer.citations.length > 0 && (
              <details className="citation-detail">
                <summary>Show cited evidence text</summary>
                <ul>
                  {answer.citations.map((citation, index) => (
                    <li key={`${citation.evidenceId ?? 'none'}-quote-${index}`}>
                      <strong>{citation.title}</strong> — &ldquo;{citation.quote}&rdquo;
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="approval-row">
              <button type="button" onClick={() => setApproval(answer.id, 'approved')} disabled={!canEdit || busy}>
                Approve to send
              </button>
              <button type="button" className="ghost-button" onClick={() => setApproval(answer.id, 'rejected')} disabled={!canEdit || busy}>
                Reject
              </button>
            </div>
          </article>
        ))}
      </div>

      <section className="governance-section">
        <div className="section-heading">
          <span>AI governance register</span>
          <h2>Vendor risk cockpit</h2>
        </div>
        <div className="panel governance-summary">
          <strong>{governance.averageRisk}</strong>
          <span>average AI vendor risk</span>
          <div className="metrics compact">
            <div><strong>{governance.total}</strong><span>AI systems</span></div>
            <div><strong>{governance.euExposed}</strong><span>EU-exposed</span></div>
            <div><strong>{governance.high + governance.critical}</strong><span>high/critical</span></div>
            <div><strong>{governance.missingControls}</strong><span>missing controls</span></div>
          </div>
        </div>
        <div className="vendor-list">
          {assessments.map((vendor) => (
            <article className="vendor-card" key={vendor.id}>
              <div className="answer-topline">
                <span>{vendor.owner}</span>
                <strong>{vendor.riskBand} · {vendor.riskScore}</strong>
              </div>
              <h3>{vendor.name}</h3>
              <p>{vendor.useCase}</p>
              <div className="citation-row">
                {vendor.missingControls.map((control) => (
                  <span className="missing" key={control}>{control}</span>
                ))}
              </div>
              <p className="next-action">{vendor.nextAction}</p>
              <button type="button" className="ghost-button" onClick={() => removeVendor(vendor.id)} disabled={!canEdit || busy}>
                Remove system
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

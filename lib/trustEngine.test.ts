import { describe, expect, it } from 'vitest'
import {
  answerQuestionnaire,
  buildExecutivePacket,
  classifyDomain,
  exportMarkdown,
  parseQuestionnaire,
  sampleQuestionnaire,
  seedEvidence,
  type Evidence,
} from './trustEngine'

const vendorEvidence: Evidence = {
  id: 'ev-vendor-001',
  title: 'Subprocessor register',
  source: 'Vendor Management',
  category: 'Vendor Risk',
  owner: 'Security',
  reviewedAt: '2026-08-10',
  body: 'We maintain a subprocessor list reviewed quarterly, with a signed DPA and a vendor risk review for every critical vendor.',
}

describe('classifyDomain', () => {
  it('classifies security questionnaire domains', () => {
    expect(classifyDomain('Do you enforce MFA for admin access?')).toBe('Access Control')
    expect(classifyDomain('Is data encrypted at rest?')).toBe('Encryption')
    expect(classifyDomain('Do AI outputs require human review?')).toBe('AI Governance')
  })

  it('matches keywords on word boundaries, not substrings', () => {
    // "ai" must not fire on email/maintain, and "code" must not fire on encode.
    expect(classifyDomain('Do you retain email addresses of end users?')).not.toBe('AI Governance')
    expect(classifyDomain('Do you maintain an uptime SLA?')).not.toBe('AI Governance')
    expect(classifyDomain('Do you encode telemetry before storage?')).not.toBe('Secure SDLC')
  })

  it('still matches a pluralised keyword', () => {
    expect(classifyDomain('Do you have signed DPAs with every subprocessor?')).toBe('Vendor Risk')
  })
})

describe('parseQuestionnaire', () => {
  it('leaves terminal punctuation alone instead of appending a stray question mark', () => {
    const [item] = parseQuestionnaire('Describe your incident response and customer notification process.')
    expect(item?.question).toBe('Describe your incident response and customer notification process.')
  })

  it('adds a question mark only when the line has none', () => {
    const [item] = parseQuestionnaire('Do you enforce MFA')
    expect(item?.question).toBe('Do you enforce MFA?')
  })

  it('does not split a line on a mid-sentence hyphen', () => {
    const items = parseQuestionnaire('Explain your process - including breach notification timelines.')
    expect(items).toHaveLength(1)
    expect(items[0]?.question).toBe('Explain your process - including breach notification timelines.')
  })

  it('strips leading bullet and numbered markers', () => {
    const items = parseQuestionnaire('- Do you use MFA?\n• Is data encrypted?\n1. Do you run pen tests?')
    expect(items.map((item) => item.question)).toEqual(['Do you use MFA?', 'Is data encrypted?', 'Do you run pen tests?'])
  })

  it('splits multiple questions sharing one line', () => {
    const items = parseQuestionnaire('Do you enforce MFA? Is data encrypted?')
    expect(items.map((item) => item.question)).toEqual(['Do you enforce MFA?', 'Is data encrypted?'])
  })
})

describe('answerQuestionnaire', () => {
  it('generates evidence-backed answers and blocks missing proof', () => {
    const answers = answerQuestionnaire(sampleQuestionnaire, seedEvidence())
    expect(answers).toHaveLength(6)
    expect(answers.some((answer) => answer.status === 'ready')).toBe(true)
    expect(answers.find((answer) => answer.domain === 'Vendor Risk')?.status).toBe('blocked')
  })

  it('never asserts a control the cited evidence does not support', () => {
    // The seed evidence describes provider-managed keys, which is close to the opposite of BYOK.
    const [answer] = answerQuestionnaire('Do you allow customers to bring their own encryption keys (BYOK)?', seedEvidence())

    expect(answer?.answer).not.toMatch(/^Yes/)
    expect(answer?.answer).toContain('confirm accuracy before sending')
    expect(answer?.status).not.toBe('ready')
    expect(answer?.unsupported).toContain('byok')
  })

  it('quotes the evidence it cites', () => {
    const [answer] = answerQuestionnaire('Is customer data encrypted in transit and at rest?', seedEvidence())
    expect(answer?.answer).toContain('Encryption baseline')
    expect(answer?.answer).toContain('encrypted in transit using TLS 1.2+')
    expect(answer?.coverage).toBe(100)
    expect(answer?.unsupported).toEqual([])
  })

  it('reports unsupported terms as the reviewer wrote them, not as stems', () => {
    const [answer] = answerQuestionnaire('Do you maintain a list of subprocessors?', seedEvidence())
    expect(answer?.unsupported).toContain('subprocessors')
  })

  it('refuses to draft an answer with no citation at all', () => {
    const [answer] = answerQuestionnaire('Do you maintain a list of subprocessors and vendor risk reviews?', seedEvidence())
    expect(answer?.citations).toEqual([])
    expect(answer?.coverage).toBe(0)
    expect(answer?.answer).toContain('does not draft answers it cannot cite')
    expect(answer?.missing).toContain('Add approved evidence for Vendor Risk')
  })

  it('does not cite off-domain evidence that shares a single generic word', () => {
    const [answer] = answerQuestionnaire('Do you allow customers to bring their own encryption keys (BYOK)?', seedEvidence())
    // "customer" alone appears in the incident-response and AI records; that is not a citation.
    expect(answer?.citations.map((citation) => citation.category)).toEqual(['Encryption'])
  })

  it('unblocks a domain once matching evidence is attached', () => {
    const answers = answerQuestionnaire(
      'Do you maintain a list of subprocessors and vendor risk reviews?',
      [...seedEvidence(), vendorEvidence],
    )
    expect(answers[0]?.status).not.toBe('blocked')
    expect(answers[0]?.citations[0]?.id).toBe('ev-vendor-001')
  })

  it('flags citations that all come from another control area', () => {
    const strayEvidence: Evidence = { ...vendorEvidence, category: 'Data Privacy' }
    const [answer] = answerQuestionnaire('Do you maintain a list of subprocessors and vendor risk reviews?', [strayEvidence])
    expect(answer?.status).toBe('blocked')
    expect(answer?.missing[0]).toContain('cited records come from other control areas')
  })
})

describe('seedEvidence', () => {
  it('returns a fresh copy so callers cannot mutate the shared seed', () => {
    const first = seedEvidence()
    const second = seedEvidence()
    expect(first[0]).not.toBe(second[0])

    const target = first[0]
    if (target) target.title = 'mutated'
    expect(seedEvidence()[0]?.title).toBe('Access control standard')
  })
})

describe('exportMarkdown', () => {
  it('builds an executive packet and markdown export', () => {
    const answers = answerQuestionnaire(sampleQuestionnaire, seedEvidence())
    const packet = buildExecutivePacket(answers)
    const markdown = exportMarkdown(answers)

    expect(packet.avgCoverage).toBeGreaterThan(0)
    expect(packet.blocked).toBeGreaterThan(0)
    expect(markdown).toContain('TrustDesk AI Response Packet')
    expect(markdown).toContain('Missing evidence')
    expect(markdown).toContain('Not addressed by cited evidence')
    expect(markdown).toContain('needs human sign-off')
  })

  it('reports an empty packet without dividing by zero', () => {
    const packet = buildExecutivePacket([])
    expect(packet.avgCoverage).toBe(0)
    expect(packet.domains).toEqual([])
  })
})

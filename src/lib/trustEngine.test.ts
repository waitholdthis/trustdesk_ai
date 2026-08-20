import { describe, expect, it } from 'vitest'
import {
  answerQuestionnaire,
  buildExecutivePacket,
  classifyDomain,
  exportMarkdown,
  sampleQuestionnaire,
  seedEvidence,
} from './trustEngine'

describe('trustEngine', () => {
  it('classifies security questionnaire domains', () => {
    expect(classifyDomain('Do you enforce MFA for admin access?')).toBe('Access Control')
    expect(classifyDomain('Is data encrypted at rest?')).toBe('Encryption')
    expect(classifyDomain('Do AI outputs require human review?')).toBe('AI Governance')
  })

  it('generates evidence-backed answers and blocks missing proof', () => {
    const answers = answerQuestionnaire(sampleQuestionnaire, seedEvidence())
    expect(answers.length).toBe(6)
    expect(answers.some((answer) => answer.status === 'ready')).toBe(true)
    expect(answers.find((answer) => answer.domain === 'Vendor Risk')?.status).toBe('blocked')
  })

  it('builds an executive packet and markdown export', () => {
    const answers = answerQuestionnaire(sampleQuestionnaire, seedEvidence())
    const packet = buildExecutivePacket(answers)
    const markdown = exportMarkdown(answers)

    expect(packet.avgConfidence).toBeGreaterThan(0)
    expect(packet.blocked).toBeGreaterThan(0)
    expect(markdown).toContain('TrustDesk AI Response Packet')
    expect(markdown).toContain('Missing evidence')
  })
})

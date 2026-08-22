// @vitest-environment node
import type Anthropic from '@anthropic-ai/sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Evidence } from '@/lib/trustEngine'
import { DRAFT_MODEL, DraftUnavailableError, draftWithClaude, isDraftConfigured, setAnthropicClient } from './draft'

const encryptionEvidence: Evidence = {
  id: 'ev-enc-001',
  title: 'Encryption baseline',
  source: 'Platform Architecture',
  category: 'Encryption',
  owner: 'Engineering',
  reviewedAt: '2026-08-03',
  body: 'Customer data is encrypted in transit using TLS 1.2+ and encrypted at rest with managed keys.',
}

type CreateArgs = Anthropic.Beta.MessageCreateParamsNonStreaming

let lastRequest: CreateArgs | undefined

/** Stands in for the Anthropic client so drafting logic is testable without network access. */
function mockClient(response: Partial<Anthropic.Beta.BetaMessage>) {
  const create = vi.fn(async (args: CreateArgs) => {
    lastRequest = args
    return { stop_reason: 'end_turn', content: [], ...response } as Anthropic.Beta.BetaMessage
  })
  setAnthropicClient({ beta: { messages: { create } } } as unknown as Anthropic)
  return create
}

function textBlock(text: string, citations: unknown[] = []) {
  return { type: 'text', text, citations }
}

function charCitation(documentIndex: number, citedText: string) {
  return {
    type: 'char_location',
    cited_text: citedText,
    document_index: documentIndex,
    document_title: 'Encryption baseline',
    start_char_index: 0,
    end_char_index: citedText.length,
  }
}

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = 'test-key'
  lastRequest = undefined
})

afterEach(() => {
  setAnthropicClient(undefined)
  delete process.env.ANTHROPIC_API_KEY
})

describe('draftWithClaude', () => {
  it('sends each evidence record as its own citable document', async () => {
    mockClient({ content: [textBlock('Data is encrypted.', [charCitation(0, 'encrypted at rest')])] as never })

    await draftWithClaude({
      question: 'Is customer data encrypted at rest?',
      domain: 'Encryption',
      evidence: [encryptionEvidence],
    })

    expect(lastRequest?.model).toBe(DRAFT_MODEL)
    const content = lastRequest?.messages[0]?.content as Anthropic.Beta.BetaContentBlockParam[]
    const documents = content.filter((block) => block.type === 'document')
    expect(documents).toHaveLength(1)
    expect(documents[0]).toMatchObject({
      type: 'document',
      citations: { enabled: true },
      source: { type: 'text', media_type: 'text/plain', data: encryptionEvidence.body },
    })
  })

  it('resolves citations back to the evidence record they came from', async () => {
    mockClient({
      content: [textBlock('Yes — data is encrypted at rest.', [charCitation(0, 'encrypted at rest with managed keys')])] as never,
    })

    const answer = await draftWithClaude({
      question: 'Is customer data encrypted at rest?',
      domain: 'Encryption',
      evidence: [encryptionEvidence],
    })

    expect(answer.citations).toHaveLength(1)
    expect(answer.citations[0]).toMatchObject({
      evidenceId: 'ev-enc-001',
      title: 'Encryption baseline',
      source: 'Platform Architecture',
      quote: 'encrypted at rest with managed keys',
    })
    expect(answer.source).toBe('claude')
  })

  it('blocks an answer that cites nothing, however confident the prose', async () => {
    mockClient({ content: [textBlock('Yes, we are fully compliant with every requirement.')] as never })

    const answer = await draftWithClaude({
      question: 'Is customer data encrypted at rest?',
      domain: 'Encryption',
      evidence: [encryptionEvidence],
    })

    expect(answer.citations).toEqual([])
    expect(answer.status).toBe('blocked')
    expect(answer.coverage).toBe(0)
  })

  it('scores coverage from cited text, not from what Claude wrote', async () => {
    // The prose mentions BYOK; the citation does not. Coverage must not credit the prose.
    mockClient({
      content: [
        textBlock('We support BYOK for all customers.', [charCitation(0, 'encrypted at rest with managed keys')]),
      ] as never,
    })

    const answer = await draftWithClaude({
      question: 'Do you allow customers to bring their own encryption keys (BYOK)?',
      domain: 'Encryption',
      evidence: [encryptionEvidence],
    })

    expect(answer.unsupported).toContain('byok')
    expect(answer.status).not.toBe('ready')
  })

  it('deduplicates repeated citations of the same span', async () => {
    mockClient({
      content: [
        textBlock('Encrypted at rest.', [charCitation(0, 'encrypted at rest')]),
        textBlock(' And in transit.', [charCitation(0, 'encrypted at rest')]),
      ] as never,
    })

    const answer = await draftWithClaude({
      question: 'Is data encrypted?',
      domain: 'Encryption',
      evidence: [encryptionEvidence],
    })

    expect(answer.citations).toHaveLength(1)
    expect(answer.body).toBe('Encrypted at rest. And in transit.')
  })

  it('blocks without calling the API when no evidence is attached', async () => {
    const create = mockClient({ content: [] })

    const answer = await draftWithClaude({ question: 'Do you enforce MFA?', domain: 'Access Control', evidence: [] })

    expect(create).not.toHaveBeenCalled()
    expect(answer.status).toBe('blocked')
    expect(answer.body).toContain('No approved access control evidence')
  })

  it('surfaces a refusal instead of returning a hollow answer', async () => {
    mockClient({ stop_reason: 'refusal', content: [] })

    await expect(
      draftWithClaude({ question: 'Is data encrypted?', domain: 'Encryption', evidence: [encryptionEvidence] }),
    ).rejects.toBeInstanceOf(DraftUnavailableError)
  })

  it('rejects an empty draft rather than saving a blank answer', async () => {
    mockClient({ content: [textBlock('   ')] as never })

    await expect(
      draftWithClaude({ question: 'Is data encrypted?', domain: 'Encryption', evidence: [encryptionEvidence] }),
    ).rejects.toMatchObject({ status: 502 })
  })

  it('reports as unconfigured when no API key is present', async () => {
    delete process.env.ANTHROPIC_API_KEY
    setAnthropicClient(undefined)

    expect(isDraftConfigured()).toBe(false)
    await expect(
      draftWithClaude({ question: 'Is data encrypted?', domain: 'Encryption', evidence: [encryptionEvidence] }),
    ).rejects.toMatchObject({ status: 501 })
  })
})

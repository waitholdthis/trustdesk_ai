import Anthropic from '@anthropic-ai/sdk'
import type { AnswerCitation } from '../db/schema'
import { measureCoverage, READY_COVERAGE, type Evidence } from '../trustEngine'

export const DRAFT_MODEL = 'claude-opus-5'

export type DraftedAnswer = {
  question: string
  domain: string
  body: string
  coverage: number
  status: 'ready' | 'review' | 'blocked'
  citations: AnswerCitation[]
  unsupported: string[]
  source: 'claude'
}

export class DraftUnavailableError extends Error {
  readonly status: number

  constructor(message: string, status = 503) {
    super(message)
    this.name = 'DraftUnavailableError'
    this.status = status
  }
}

const SYSTEM_PROMPT = `You draft answers to enterprise security questionnaires for a vendor's security team.

You are given a buyer's question and a set of the vendor's APPROVED evidence records. Draft the
answer the vendor should send.

Absolute rules:
- Ground every factual claim in the supplied evidence documents. The API attaches citations to
  what you write; a sentence that cannot cite an evidence document must not assert a fact.
- Never assert a control, certification, or practice the evidence does not state. If the evidence
  is silent, partial, or describes something adjacent but not equivalent, say so plainly.
- If the evidence contradicts the question's premise, say that directly. Do not soften it into a yes.
- Do not answer "Yes" unless an evidence document states the thing being asked about.
- Where the evidence is insufficient, name exactly what additional proof the security team needs.
- No marketing language, no hedging filler. A security reviewer reads this.

Format your reply as plain prose of 2-5 sentences. Do not use markdown headings or bullet lists.
Do not restate the question. Do not add a preamble such as "Here is the answer".`

let cachedClient: Anthropic | undefined

function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new DraftUnavailableError('AI drafting is not configured — ANTHROPIC_API_KEY is unset.', 501)
  }
  cachedClient ??= new Anthropic()
  return cachedClient
}

/** Test seam so the drafting logic can be exercised without network access. */
export function setAnthropicClient(instance: Anthropic | undefined) {
  cachedClient = instance
}

export function isDraftConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY)
}

export async function draftWithClaude(input: {
  question: string
  domain: string
  evidence: Evidence[]
}): Promise<DraftedAnswer> {
  const { question, domain, evidence } = input

  if (evidence.length === 0) {
    return {
      question,
      domain,
      body: `No approved ${domain.toLowerCase()} evidence is attached to this workspace, so no answer was drafted. Attach approved evidence and regenerate.`,
      coverage: 0,
      status: 'blocked',
      citations: [],
      unsupported: measureCoverage(question, '').unsupported,
      source: 'claude',
    }
  }

  // Each record becomes its own citable document, so a citation resolves to exactly one
  // evidence row rather than an offset into a concatenated blob.
  const documents = evidence.map<Anthropic.Beta.BetaContentBlockParam>((record) => ({
    type: 'document',
    source: { type: 'text', media_type: 'text/plain', data: record.body },
    title: `${record.title} — ${record.source} (reviewed ${record.reviewedAt})`,
    context: `Control area: ${record.category}. Owner: ${record.owner}.`,
    citations: { enabled: true },
  }))

  let response: Anthropic.Beta.BetaMessage
  try {
    response = await client().beta.messages.create({
      model: DRAFT_MODEL,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [
        {
          role: 'user',
          content: [
            ...documents,
            {
              type: 'text',
              text: `Buyer's question (control area: ${domain}):\n\n${question}`,
            },
          ],
        },
      ],
    })
  } catch (error) {
    throw toDraftError(error)
  }

  if (response.stop_reason === 'refusal') {
    throw new DraftUnavailableError(
      'Claude declined to draft this answer. Draft it manually or use the deterministic engine.',
      422,
    )
  }

  const { body, citations } = collectAnswer(response, evidence)

  if (!body.trim()) {
    throw new DraftUnavailableError('Claude returned an empty draft.', 502)
  }

  // Coverage is measured against the text Claude actually cited, not against what it wrote.
  // An eloquent uncited paragraph scores zero, which is the point.
  const citedText = citations.map((citation) => citation.quote).join(' ')
  const { coverage, unsupported } = measureCoverage(question, citedText)

  const status: DraftedAnswer['status'] =
    citations.length === 0 ? 'blocked' : coverage >= READY_COVERAGE ? 'ready' : 'review'

  return { question, domain, body, coverage, status, citations, unsupported, source: 'claude' }
}

function collectAnswer(
  response: Anthropic.Beta.BetaMessage,
  evidence: Evidence[],
): { body: string; citations: AnswerCitation[] } {
  const parts: string[] = []
  const citations: AnswerCitation[] = []
  const seen = new Set<string>()

  for (const block of response.content) {
    if (block.type !== 'text') continue
    parts.push(block.text)
    for (const citation of block.citations ?? []) {
      if (citation.type !== 'char_location') continue
      const record = evidence[citation.document_index]
      const key = `${record?.id ?? citation.document_index}:${citation.start_char_index}:${citation.end_char_index}`
      if (seen.has(key)) continue
      seen.add(key)
      citations.push({
        evidenceId: record?.id ?? null,
        title: record?.title ?? citation.document_title ?? 'Cited evidence',
        source: record?.source ?? 'Approved evidence',
        quote: citation.cited_text,
        startCharIndex: citation.start_char_index,
        endCharIndex: citation.end_char_index,
      })
    }
  }

  return { body: parts.join('').trim(), citations }
}

function toDraftError(error: unknown): Error {
  if (error instanceof DraftUnavailableError) return error
  if (error instanceof Anthropic.AuthenticationError) {
    return new DraftUnavailableError('The Anthropic API key was rejected.', 502)
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new DraftUnavailableError('Claude is rate limited. Try again shortly.', 429)
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new DraftUnavailableError(`Claude rejected the drafting request: ${error.message}`, 502)
  }
  if (error instanceof Anthropic.APIError) {
    return new DraftUnavailableError(`Claude API error (${error.status ?? 'unknown'}).`, 502)
  }
  return new DraftUnavailableError('Claude drafting failed unexpectedly.', 502)
}

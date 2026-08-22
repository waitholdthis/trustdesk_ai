import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { draftWithClaude, isDraftConfigured } from '@/lib/ai/draft'
import { getWorkspace, listEvidence, replaceAnswers, recordAudit } from '@/lib/db/queries'
import type { AnswerCitation } from '@/lib/db/schema'
import { requireTenant } from '@/lib/session'
import { answerQuestionnaire, parseQuestionnaire, type Evidence } from '@/lib/trustEngine'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

type Params = { params: Promise<{ workspaceId: string }> }

const schema = z.object({
  engine: z.enum(['deterministic', 'claude']).default('deterministic'),
})

/** Ceiling on Claude calls per request so one huge paste cannot run up an unbounded bill. */
const MAX_AI_QUESTIONS = 40

export async function POST(request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    const { engine } = await parseBody(request, schema)

    const workspace = await getWorkspace(context, workspaceId)
    const rows = await listEvidence(context, workspaceId)
    const evidence: Evidence[] = rows.map((row) => ({
      id: row.id,
      title: row.title,
      source: row.source,
      category: row.category,
      owner: row.owner,
      reviewedAt: row.reviewedAt,
      body: row.body,
    }))

    if (engine === 'claude') {
      if (!isDraftConfigured()) {
        // Surfaced as 501 by the error mapper; the UI falls back to the deterministic engine.
        const { DraftUnavailableError } = await import('@/lib/ai/draft')
        throw new DraftUnavailableError('AI drafting is not configured — ANTHROPIC_API_KEY is unset.', 501)
      }
      const items = parseQuestionnaire(workspace.questionnaire).slice(0, MAX_AI_QUESTIONS)
      // Sequential: questionnaires are small and this keeps us far from rate limits.
      const drafted = []
      for (const item of items) {
        const relevant = evidence.filter((record) => record.category === item.domain)
        const answer = await draftWithClaude({
          question: item.question,
          domain: item.domain,
          evidence: relevant.length > 0 ? relevant : evidence.slice(0, 8),
        })
        drafted.push(answer)
      }

      const saved = await replaceAnswers(
        context,
        workspaceId,
        drafted.map((answer) => ({
          question: answer.question,
          domain: answer.domain,
          body: answer.body,
          coverage: answer.coverage,
          status: answer.status,
          approval: 'draft' as const,
          source: 'claude' as const,
          citations: answer.citations,
          unsupported: answer.unsupported,
        })),
      )
      await recordAudit(context, {
        action: 'answers.draft',
        subjectType: 'workspace',
        subjectId: workspaceId,
        metadata: { engine: 'claude', count: saved.length },
      })
      return { answers: saved, engine: 'claude' as const }
    }

    const deterministic = answerQuestionnaire(workspace.questionnaire, evidence)
    const saved = await replaceAnswers(
      context,
      workspaceId,
      deterministic.map((answer) => ({
        question: answer.question,
        domain: answer.domain,
        body: answer.answer,
        coverage: answer.coverage,
        status: answer.status,
        approval: 'draft' as const,
        source: 'deterministic' as const,
        citations: answer.citations.map<AnswerCitation>((citation) => ({
          evidenceId: citation.id,
          title: citation.title,
          source: citation.source,
          quote: citation.body.slice(0, 400),
        })),
        unsupported: answer.unsupported,
      })),
    )
    await recordAudit(context, {
      action: 'answers.draft',
      subjectType: 'workspace',
      subjectId: workspaceId,
      metadata: { engine: 'deterministic', count: saved.length },
    })
    return { answers: saved, engine: 'deterministic' as const }
  })
}

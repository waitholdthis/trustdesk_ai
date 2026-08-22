import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { addEvidence, listEvidence } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'
import { classifyDomain } from '@/lib/trustEngine'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ workspaceId: string }> }

const createSchema = z.object({
  body: z.string().trim().min(1).max(20_000),
  title: z.string().trim().max(120).optional(),
  source: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  owner: z.string().trim().max(80).optional(),
  reviewedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export async function GET(_request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    return { evidence: await listEvidence(context, workspaceId) }
  })
}

export async function POST(request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    const input = await parseBody(request, createSchema)
    const firstLine = input.body.split('\n')[0] ?? input.body
    const record = await addEvidence(context, workspaceId, {
      title: input.title || firstLine.slice(0, 64) || 'Custom evidence',
      source: input.source || 'Uploaded note',
      category: input.category || classifyDomain(input.body),
      owner: input.owner || 'Security',
      reviewedAt: input.reviewedAt || new Date().toISOString().slice(0, 10),
      body: input.body,
    })
    return { evidence: record }
  })
}

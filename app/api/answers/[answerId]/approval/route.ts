import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { setAnswerApproval } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ answerId: string }> }

const schema = z.object({ approval: z.enum(['approved', 'rejected', 'draft']) })

export async function POST(request: Request, { params }: Params) {
  return route(async () => {
    const { answerId } = await params
    const context = await requireTenant()
    const { approval } = await parseBody(request, schema)
    return { answer: await setAnswerApproval(context, answerId, approval) }
  })
}

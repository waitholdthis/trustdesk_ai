import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { createWorkspace, listWorkspaces } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'
import { sampleQuestionnaire } from '@/lib/trustEngine'

export const dynamic = 'force-dynamic'

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  questionnaire: z.string().max(20_000).optional(),
})

export async function GET() {
  return route(async () => {
    const context = await requireTenant()
    return { workspaces: await listWorkspaces(context) }
  })
}

export async function POST(request: Request) {
  return route(async () => {
    const context = await requireTenant()
    const body = await parseBody(request, createSchema)
    const workspace = await createWorkspace(context, {
      name: body.name,
      questionnaire: body.questionnaire ?? sampleQuestionnaire,
    })
    return { workspace }
  })
}

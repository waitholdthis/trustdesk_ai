import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { deleteWorkspace, getWorkspace, listAnswers, listEvidence, listVendors, updateWorkspace } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ workspaceId: string }> }

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  questionnaire: z.string().max(20_000).optional(),
})

export async function GET(_request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    const [workspace, evidence, vendors, answers] = await Promise.all([
      getWorkspace(context, workspaceId),
      listEvidence(context, workspaceId),
      listVendors(context, workspaceId),
      listAnswers(context, workspaceId),
    ])
    return { workspace, evidence, vendors, answers }
  })
}

export async function PATCH(request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    const body = await parseBody(request, patchSchema)
    return { workspace: await updateWorkspace(context, workspaceId, body) }
  })
}

export async function DELETE(_request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    await deleteWorkspace(context, workspaceId)
    return { deleted: true }
  })
}

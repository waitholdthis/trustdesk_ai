import { route } from '@/lib/api'
import { deleteEvidence } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ evidenceId: string }> }

export async function DELETE(_request: Request, { params }: Params) {
  return route(async () => {
    const { evidenceId } = await params
    const context = await requireTenant()
    await deleteEvidence(context, evidenceId)
    return { deleted: true }
  })
}

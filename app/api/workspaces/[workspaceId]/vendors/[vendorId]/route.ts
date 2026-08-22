import { route } from '@/lib/api'
import { deleteVendor } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ vendorId: string }> }

export async function DELETE(_request: Request, { params }: Params) {
  return route(async () => {
    const { vendorId } = await params
    const context = await requireTenant()
    await deleteVendor(context, vendorId)
    return { deleted: true }
  })
}

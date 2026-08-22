import { z } from 'zod'
import { parseBody, route } from '@/lib/api'
import { addVendor, listVendors } from '@/lib/db/queries'
import { requireTenant } from '@/lib/session'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ workspaceId: string }> }

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  useCase: z.string().trim().min(1).max(20_000),
  owner: z.string().trim().max(80).optional(),
  dataSensitivity: z.enum(['low', 'medium', 'high']).default('medium'),
  euExposure: z.boolean().default(false),
  customerImpact: z.boolean().default(false),
  hasDpa: z.boolean().default(false),
  humanReview: z.boolean().default(true),
  trainingOptOut: z.boolean().default(false),
  evidenceIds: z.array(z.string()).max(12).default([]),
})

export async function GET(_request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    return { vendors: await listVendors(context, workspaceId) }
  })
}

export async function POST(request: Request, { params }: Params) {
  return route(async () => {
    const { workspaceId } = await params
    const context = await requireTenant()
    const input = await parseBody(request, createSchema)
    const vendor = await addVendor(context, workspaceId, {
      ...input,
      owner: input.owner || 'AI Governance',
    })
    return { vendor }
  })
}

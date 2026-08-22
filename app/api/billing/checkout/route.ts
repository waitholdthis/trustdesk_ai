import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { parseBody, toErrorResponse } from '@/lib/api'
import { BillingUnavailableError, ensureCustomer, getStripe, priceIdFor } from '@/lib/billing/stripe'
import { getDb } from '@/lib/db/client'
import { organizations } from '@/lib/db/schema'
import { auth } from '@/lib/auth'
import { requireTenant } from '@/lib/session'
import { assertRole } from '@/lib/tenancy'

export const dynamic = 'force-dynamic'

const schema = z.object({ plan: z.enum(['pilot', 'growth']) })

export async function POST(request: Request) {
  try {
    const context = await requireTenant()
    assertRole(context, 'admin')
    const { plan } = await parseBody(request, schema)

    const session = await auth()
    const email = session?.user?.email
    if (!email) throw new BillingUnavailableError('A verified email is required to start checkout.')

    const db = getDb()
    const [organization] = await db.select().from(organizations).where(eq(organizations.id, context.organizationId)).limit(1)
    if (!organization) throw new BillingUnavailableError('Organization not found.')

    const customerId = await ensureCustomer(organization, email)
    if (!organization.stripeCustomerId) {
      await db.update(organizations).set({ stripeCustomerId: customerId }).where(eq(organizations.id, organization.id))
    }

    const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
    const checkout = await getStripe().checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceIdFor(plan), quantity: 1 }],
      success_url: `${appUrl}/workspaces?checkout=success`,
      cancel_url: `${appUrl}/workspaces?checkout=cancelled`,
      client_reference_id: organization.id,
      subscription_data: { metadata: { organizationId: organization.id } },
    })

    return NextResponse.json({ url: checkout.url })
  } catch (error) {
    if (error instanceof BillingUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return toErrorResponse(error)
  }
}

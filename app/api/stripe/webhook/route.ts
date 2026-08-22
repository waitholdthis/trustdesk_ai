import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { getStripe } from '@/lib/billing/stripe'
import { getDb } from '@/lib/db/client'
import { organizations, subscriptions } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

/**
 * Stripe signs the raw body, so this route must read text() — parsing to JSON first would
 * change the bytes and every signature check would fail.
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Billing webhooks are not configured.' }, { status: 501 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 })
  }

  let event: Stripe.Event
  try {
    event = await getStripe().webhooks.constructEventAsync(await request.text(), signature, secret)
  } catch {
    // Never trust an unverified payload — an attacker could otherwise upgrade any org.
    return NextResponse.json({ error: 'Signature verification failed.' }, { status: 400 })
  }

  try {
    await handleEvent(event)
  } catch (error) {
    console.error(`Stripe webhook ${event.type} failed:`, error)
    // 500 so Stripe retries rather than dropping the state change.
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      await syncSubscription(event.data.object)
      break
    }
    default:
      break
  }
}

async function syncSubscription(subscription: Stripe.Subscription): Promise<void> {
  const db = getDb()
  const organizationId = await resolveOrganizationId(subscription)
  if (!organizationId) return

  const status = mapStatus(subscription.status)
  const item = subscription.items.data[0]
  const periodEnd = item?.current_period_end

  await db
    .insert(subscriptions)
    .values({
      organizationId,
      stripeSubscriptionId: subscription.id,
      stripePriceId: item?.price.id ?? null,
      status,
      currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: subscriptions.organizationId,
      set: {
        stripeSubscriptionId: subscription.id,
        stripePriceId: item?.price.id ?? null,
        status,
        currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
        cancelAtPeriodEnd: subscription.cancel_at_period_end,
        updatedAt: new Date(),
      },
    })

  const plan = status === 'active' || status === 'trialing' ? planForPrice(item?.price.id) : 'trial'
  await db.update(organizations).set({ plan }).where(eq(organizations.id, organizationId))
}

async function resolveOrganizationId(subscription: Stripe.Subscription): Promise<string | undefined> {
  const fromMetadata = subscription.metadata?.organizationId
  if (fromMetadata) return fromMetadata

  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id
  const [row] = await getDb()
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.stripeCustomerId, customerId))
    .limit(1)
  return row?.id
}

function mapStatus(status: Stripe.Subscription.Status) {
  switch (status) {
    case 'active':
      return 'active' as const
    case 'trialing':
      return 'trialing' as const
    case 'past_due':
    case 'unpaid':
      return 'past_due' as const
    case 'canceled':
    case 'paused':
      return 'canceled' as const
    default:
      return 'incomplete' as const
  }
}

function planForPrice(priceId: string | undefined) {
  if (priceId && priceId === process.env.STRIPE_PRICE_GROWTH) return 'growth' as const
  if (priceId && priceId === process.env.STRIPE_PRICE_PILOT) return 'pilot' as const
  return 'trial' as const
}

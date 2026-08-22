import Stripe from 'stripe'
import type { Organization } from '../db/schema'

export type PlanId = 'pilot' | 'growth'

export const plans: Record<PlanId, { label: string; priceEnv: string; blurb: string }> = {
  pilot: { label: 'Paid pilot', priceEnv: 'STRIPE_PRICE_PILOT', blurb: 'One questionnaire, reviewed and returned.' },
  growth: { label: 'Growth', priceEnv: 'STRIPE_PRICE_GROWTH', blurb: 'Unlimited workspaces and AI drafting.' },
}

let cached: Stripe | undefined

export class BillingUnavailableError extends Error {
  readonly status = 501

  constructor(message = 'Billing is not configured — STRIPE_SECRET_KEY is unset.') {
    super(message)
    this.name = 'BillingUnavailableError'
  }
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new BillingUnavailableError()
  cached ??= new Stripe(key)
  return cached
}

export function isBillingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

export function priceIdFor(plan: PlanId): string {
  const priceId = process.env[plans[plan].priceEnv]
  if (!priceId) throw new BillingUnavailableError(`${plans[plan].priceEnv} is not set.`)
  return priceId
}

/**
 * Reuses the organization's Stripe customer when one exists so a second checkout does not
 * orphan the first subscription under a duplicate customer.
 */
export async function ensureCustomer(organization: Organization, email: string): Promise<string> {
  if (organization.stripeCustomerId) return organization.stripeCustomerId
  const customer = await getStripe().customers.create({
    email,
    name: organization.name,
    metadata: { organizationId: organization.id },
  })
  return customer.id
}

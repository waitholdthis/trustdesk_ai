import { z } from 'zod'

/**
 * Validated lazily rather than at module load: `next build` imports these modules to
 * collect routes, and a build should not require production secrets to be present.
 */
const serverSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters'),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_PILOT: z.string().min(1).optional(),
  STRIPE_PRICE_GROWTH: z.string().min(1).optional(),
  APP_URL: z.string().url().default('http://localhost:3000'),
})

export type ServerEnv = z.infer<typeof serverSchema>

/** Distinguishes "the operator has not configured this deployment" from a genuine bug. */
export class ConfigurationError extends Error {
  readonly status = 503

  constructor(message: string) {
    super(message)
    this.name = 'ConfigurationError'
  }
}

let cached: ServerEnv | undefined

export function serverEnv(): ServerEnv {
  if (cached) return cached
  const parsed = serverSchema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new ConfigurationError(`Invalid server environment — ${issues}`)
  }
  cached = parsed.data
  return cached
}

/** Feature availability, so routes can degrade instead of throwing on a missing key. */
export function features() {
  return {
    ai: Boolean(process.env.ANTHROPIC_API_KEY),
    billing: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),
  }
}

/** Test-only: drop the memoised env so a test can swap process.env between cases. */
export function resetEnvCache() {
  cached = undefined
}

import { z } from 'zod'

/**
 * Validated lazily rather than at module load: `next build` imports these modules to
 * collect routes, and a build should not require production secrets to be present.
 */
/**
 * A blank line in .env (`ANTHROPIC_API_KEY=`) arrives as an empty string, not undefined.
 * Optional settings must treat the two identically, or copying .env.example and leaving the
 * optional keys blank — exactly what that file instructs — fails validation.
 */
const optional = () => z.preprocess((value) => (value === '' ? undefined : value), z.string().min(1).optional())

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters'),
  ANTHROPIC_API_KEY: optional(),
  STRIPE_SECRET_KEY: optional(),
  STRIPE_WEBHOOK_SECRET: optional(),
  STRIPE_PRICE_PILOT: optional(),
  STRIPE_PRICE_GROWTH: optional(),
  APP_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().default('http://localhost:3000'),
  ),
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

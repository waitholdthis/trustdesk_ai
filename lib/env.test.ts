// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConfigurationError, features, resetEnvCache, serverEnv } from './env'

const REQUIRED = {
  DATABASE_URL: 'postgresql://user:pass@host/db',
  AUTH_SECRET: 'a-secret-that-is-long-enough',
}

const MANAGED = [
  'DATABASE_URL',
  'AUTH_SECRET',
  'APP_URL',
  'ANTHROPIC_API_KEY',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_PRICE_PILOT',
  'STRIPE_PRICE_GROWTH',
]

let saved: Record<string, string | undefined> = {}

beforeEach(() => {
  saved = Object.fromEntries(MANAGED.map((key) => [key, process.env[key]]))
  for (const key of MANAGED) delete process.env[key]
  resetEnvCache()
})

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  resetEnvCache()
})

describe('serverEnv', () => {
  it('accepts blank optional keys, the shape .env.example produces', () => {
    Object.assign(process.env, REQUIRED, {
      // Exactly what `KEY=` in a .env file yields.
      ANTHROPIC_API_KEY: '',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      STRIPE_PRICE_PILOT: '',
      STRIPE_PRICE_GROWTH: '',
      APP_URL: '',
    })

    const env = serverEnv()
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(env.STRIPE_SECRET_KEY).toBeUndefined()
    expect(env.APP_URL).toBe('http://localhost:3000')
  })

  it('accepts optional keys being absent entirely', () => {
    Object.assign(process.env, REQUIRED)
    expect(serverEnv().ANTHROPIC_API_KEY).toBeUndefined()
  })

  it('keeps optional values when they are provided', () => {
    Object.assign(process.env, REQUIRED, { ANTHROPIC_API_KEY: 'sk-ant-xxx', APP_URL: 'https://trustdesk.example' })
    expect(serverEnv().ANTHROPIC_API_KEY).toBe('sk-ant-xxx')
    expect(serverEnv().APP_URL).toBe('https://trustdesk.example')
  })

  it('names every missing required variable', () => {
    expect(() => serverEnv()).toThrow(ConfigurationError)
    try {
      serverEnv()
    } catch (error) {
      expect((error as Error).message).toContain('DATABASE_URL')
      expect((error as Error).message).toContain('AUTH_SECRET')
    }
  })

  it('rejects a too-short AUTH_SECRET', () => {
    Object.assign(process.env, { ...REQUIRED, AUTH_SECRET: 'short' })
    expect(() => serverEnv()).toThrow(/AUTH_SECRET/)
  })
})

describe('features', () => {
  it('treats a blank key as the feature being off', () => {
    Object.assign(process.env, REQUIRED, { ANTHROPIC_API_KEY: '', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '' })
    expect(features()).toEqual({ ai: false, billing: false })
  })

  it('reports features on once their keys are set', () => {
    Object.assign(process.env, REQUIRED, {
      ANTHROPIC_API_KEY: 'sk-ant-xxx',
      STRIPE_SECRET_KEY: 'sk_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
    })
    expect(features()).toEqual({ ai: true, billing: true })
  })
})

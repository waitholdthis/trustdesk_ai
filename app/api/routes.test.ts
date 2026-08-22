// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TenantContext } from '@/lib/tenancy'
import { createTestDb, seedOrg, type TestDb } from '@/test/db'

// Replaces only the session lookup; every other layer (zod, queries, SQL, error mapping)
// is the real thing running against a real Postgres.
const requireTenant = vi.fn<() => Promise<TenantContext>>()
vi.mock('@/lib/session', () => ({ requireTenant: () => requireTenant(), currentUserId: async () => undefined }))

const { setDb } = await import('@/lib/db/client')
const workspacesRoute = await import('./workspaces/route')
const workspaceRoute = await import('./workspaces/[workspaceId]/route')
const evidenceRoute = await import('./workspaces/[workspaceId]/evidence/route')
const draftRoute = await import('./workspaces/[workspaceId]/draft/route')
const approvalRoute = await import('./answers/[answerId]/approval/route')
const webhookRoute = await import('./stripe/webhook/route')

function post(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

let harness: TestDb
let acme: Awaited<ReturnType<typeof seedOrg>>
let northwind: Awaited<ReturnType<typeof seedOrg>>

beforeAll(async () => {
  harness = await createTestDb()
  setDb(harness.db)
})

afterAll(async () => {
  await harness.close()
})

beforeEach(async () => {
  await harness.reset()
  acme = await seedOrg(harness.db, { orgName: 'Acme', slug: 'acme', email: 'owner@acme.test' })
  northwind = await seedOrg(harness.db, { orgName: 'Northwind', slug: 'northwind', email: 'owner@northwind.test' })
  requireTenant.mockImplementation(async () => acme)
})

describe('workspace routes', () => {
  it('creates and lists a workspace for the signed-in tenant', async () => {
    const created = await workspacesRoute.POST(post({ name: 'Acme Enterprise Review' }))
    expect(created.status).toBe(200)
    const { workspace } = await created.json()
    expect(workspace.name).toBe('Acme Enterprise Review')
    expect(workspace.questionnaire).toContain('Do you enforce MFA')

    const listed = await workspacesRoute.GET()
    const { workspaces } = await listed.json()
    expect(workspaces).toHaveLength(1)
  })

  it('rejects an invalid body with 422 and names the field', async () => {
    const response = await workspacesRoute.POST(post({ name: '' }))
    expect(response.status).toBe(422)
    const payload = await response.json()
    expect(payload.error).toContain('Invalid request body')
    expect(payload.issues.join(' ')).toContain('name')
  })

  it('rejects a non-JSON body with 422 rather than a 500', async () => {
    const response = await workspacesRoute.POST(
      new Request('http://localhost/api', { method: 'POST', body: 'not json' }),
    )
    expect(response.status).toBe(422)
  })

  it('returns 404 when another tenant requests the workspace', async () => {
    const created = await workspacesRoute.POST(post({ name: 'Acme Enterprise Review' }))
    const { workspace } = await created.json()

    requireTenant.mockImplementation(async () => northwind)
    const response = await workspaceRoute.GET(new Request('http://localhost'), {
      params: Promise.resolve({ workspaceId: workspace.id }),
    })

    expect(response.status).toBe(404)
  })
})

describe('evidence and drafting', () => {
  async function makeWorkspace() {
    const created = await workspacesRoute.POST(post({ name: 'Acme Enterprise Review' }))
    const { workspace } = await created.json()
    return workspace.id as string
  }

  it('classifies evidence on the server and returns the stored row', async () => {
    const workspaceId = await makeWorkspace()
    const response = await evidenceRoute.POST(
      post({ body: 'We maintain a subprocessor register reviewed quarterly with a signed DPA per vendor.' }),
      { params: Promise.resolve({ workspaceId }) },
    )

    expect(response.status).toBe(200)
    const { evidence } = await response.json()
    expect(evidence.category).toBe('Vendor Risk')
    expect(evidence.title).toContain('subprocessor register')
  })

  it('drafts deterministic answers that require sign-off', async () => {
    const workspaceId = await makeWorkspace()
    await evidenceRoute.POST(
      post({ body: 'Customer data is encrypted in transit using TLS 1.2+ and encrypted at rest with managed keys.' }),
      { params: Promise.resolve({ workspaceId }) },
    )

    const response = await draftRoute.POST(post({ engine: 'deterministic' }), {
      params: Promise.resolve({ workspaceId }),
    })
    expect(response.status).toBe(200)
    const { answers, engine } = await response.json()

    expect(engine).toBe('deterministic')
    expect(answers.length).toBeGreaterThan(0)
    expect(answers.every((answer: { approval: string }) => answer.approval === 'draft')).toBe(true)
    expect(answers.every((answer: { body: string }) => !answer.body.startsWith('Yes.'))).toBe(true)
  })

  it('replaces prior answers instead of accumulating duplicates', async () => {
    const workspaceId = await makeWorkspace()
    const first = await draftRoute.POST(post({ engine: 'deterministic' }), {
      params: Promise.resolve({ workspaceId }),
    })
    const second = await draftRoute.POST(post({ engine: 'deterministic' }), {
      params: Promise.resolve({ workspaceId }),
    })

    expect((await first.json()).answers.length).toBe((await second.json()).answers.length)
    const listed = await workspaceRoute.GET(new Request('http://localhost'), {
      params: Promise.resolve({ workspaceId }),
    })
    const { answers } = await listed.json()
    expect(answers.length).toBeGreaterThan(0)
  })

  it('returns 501 for Claude drafting when no API key is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const workspaceId = await makeWorkspace()

    const response = await draftRoute.POST(post({ engine: 'claude' }), {
      params: Promise.resolve({ workspaceId }),
    })

    expect(response.status).toBe(501)
    expect((await response.json()).error).toContain('ANTHROPIC_API_KEY')
  })

  it('records reviewer approval through the API', async () => {
    const workspaceId = await makeWorkspace()
    const drafted = await draftRoute.POST(post({ engine: 'deterministic' }), {
      params: Promise.resolve({ workspaceId }),
    })
    const { answers } = await drafted.json()
    const target = answers[0]

    const response = await approvalRoute.POST(post({ approval: 'approved' }), {
      params: Promise.resolve({ answerId: target.id }),
    })

    expect(response.status).toBe(200)
    const { answer } = await response.json()
    expect(answer.approval).toBe('approved')
    expect(answer.approvedBy).toBe(acme.userId)
  })

  it('rejects an unknown approval value', async () => {
    const workspaceId = await makeWorkspace()
    const drafted = await draftRoute.POST(post({ engine: 'deterministic' }), {
      params: Promise.resolve({ workspaceId }),
    })
    const { answers } = await drafted.json()

    const response = await approvalRoute.POST(post({ approval: 'send-it' }), {
      params: Promise.resolve({ answerId: answers[0].id }),
    })
    expect(response.status).toBe(422)
  })
})

describe('stripe webhook', () => {
  afterEach(() => {
    delete process.env.STRIPE_WEBHOOK_SECRET
    delete process.env.STRIPE_SECRET_KEY
  })

  it('returns 501 when billing is not configured', async () => {
    const response = await webhookRoute.POST(post({ type: 'customer.subscription.created' }))
    expect(response.status).toBe(501)
  })

  it('rejects a payload with no signature header', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
    process.env.STRIPE_SECRET_KEY = 'sk_test'

    const response = await webhookRoute.POST(post({ type: 'customer.subscription.created' }))
    expect(response.status).toBe(400)
    expect((await response.json()).error).toContain('Missing stripe-signature')
  })

  it('rejects a forged signature', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
    process.env.STRIPE_SECRET_KEY = 'sk_test'

    const response = await webhookRoute.POST(
      new Request('http://localhost/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=1,v1=forged' },
        body: JSON.stringify({ type: 'customer.subscription.created' }),
      }),
    )

    expect(response.status).toBe(400)
    expect((await response.json()).error).toContain('Signature verification failed')
  })
})

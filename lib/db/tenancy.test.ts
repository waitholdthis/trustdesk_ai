// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDb, seedOrg, type TestDb } from '@/test/db'
import { TenantAccessError } from '@/lib/tenancy'
import {
  addEvidence,
  addVendor,
  createWorkspace,
  deleteEvidence,
  deleteWorkspace,
  getWorkspace,
  listAnswers,
  listAudit,
  listEvidence,
  listVendors,
  listWorkspaces,
  replaceAnswers,
  setAnswerApproval,
  updateWorkspace,
} from './queries'

const evidenceInput = {
  title: 'Access control standard',
  source: 'IAM',
  category: 'Access Control',
  owner: 'Security',
  reviewedAt: '2026-08-01',
  body: 'All production systems require SSO and MFA.',
}

let harness: TestDb
let acme: Awaited<ReturnType<typeof seedOrg>>
let northwind: Awaited<ReturnType<typeof seedOrg>>

beforeAll(async () => {
  harness = await createTestDb()
})

afterAll(async () => {
  await harness.close()
})

beforeEach(async () => {
  await harness.reset()
  acme = await seedOrg(harness.db, { orgName: 'Acme', slug: 'acme', email: 'owner@acme.test' })
  northwind = await seedOrg(harness.db, { orgName: 'Northwind', slug: 'northwind', email: 'owner@northwind.test' })
})

describe('tenant isolation', () => {
  it('never lists another organization workspaces', async () => {
    await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    await createWorkspace(northwind, { name: 'Northwind review' }, harness.db)

    const acmeRows = await listWorkspaces(acme, harness.db)
    const northwindRows = await listWorkspaces(northwind, harness.db)

    expect(acmeRows.map((row) => row.name)).toEqual(['Acme review'])
    expect(northwindRows.map((row) => row.name)).toEqual(['Northwind review'])
  })

  it('returns 404 rather than 403 when reading across tenants', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)

    // 404 so a non-member cannot confirm the workspace exists at all.
    await expect(getWorkspace(northwind, workspace.id, harness.db)).rejects.toMatchObject({
      name: 'TenantAccessError',
      status: 404,
    })
  })

  it('refuses cross-tenant updates and deletes', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)

    await expect(updateWorkspace(northwind, workspace.id, { name: 'Stolen' }, harness.db)).rejects.toBeInstanceOf(
      TenantAccessError,
    )
    await expect(deleteWorkspace(northwind, workspace.id, harness.db)).rejects.toBeInstanceOf(TenantAccessError)

    const still = await getWorkspace(acme, workspace.id, harness.db)
    expect(still.name).toBe('Acme review')
  })

  it('refuses to attach evidence to another tenant workspace', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)

    await expect(addEvidence(northwind, workspace.id, evidenceInput, harness.db)).rejects.toBeInstanceOf(
      TenantAccessError,
    )
    expect(await listEvidence(acme, workspace.id, harness.db)).toHaveLength(0)
  })

  it('refuses to delete another tenant evidence by id', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const record = await addEvidence(acme, workspace.id, evidenceInput, harness.db)

    await expect(deleteEvidence(northwind, record.id, harness.db)).rejects.toMatchObject({ status: 404 })
    expect(await listEvidence(acme, workspace.id, harness.db)).toHaveLength(1)
  })

  it('refuses to read or list another tenant AI register', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    await addVendor(
      acme,
      workspace.id,
      {
        name: 'Support Copilot',
        owner: 'CS',
        useCase: 'Drafts replies.',
        dataSensitivity: 'medium',
        euExposure: true,
        customerImpact: true,
        hasDpa: true,
        humanReview: true,
        trainingOptOut: true,
        evidenceIds: [],
      },
      harness.db,
    )

    await expect(listVendors(northwind, workspace.id, harness.db)).rejects.toMatchObject({ status: 404 })
    expect(await listVendors(acme, workspace.id, harness.db)).toHaveLength(1)
  })

  it('scopes the audit log to the acting organization', async () => {
    await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    await createWorkspace(northwind, { name: 'Northwind review' }, harness.db)

    const entries = await listAudit(acme, 100, harness.db)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.organizationId).toBe(acme.organizationId)
  })
})

describe('role enforcement', () => {
  it('blocks a viewer from creating or mutating', async () => {
    const viewer = { ...acme, role: 'viewer' as const }
    await expect(createWorkspace(viewer, { name: 'Nope' }, harness.db)).rejects.toMatchObject({ status: 403 })
  })

  it('blocks a member from deleting a workspace but allows an admin', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const member = { ...acme, role: 'member' as const }
    const admin = { ...acme, role: 'admin' as const }

    await expect(deleteWorkspace(member, workspace.id, harness.db)).rejects.toMatchObject({ status: 403 })
    await expect(deleteWorkspace(admin, workspace.id, harness.db)).resolves.toBeUndefined()
  })

  it('blocks a viewer from reading the audit log', async () => {
    const viewer = { ...acme, role: 'viewer' as const }
    await expect(listAudit(viewer, 10, harness.db)).rejects.toMatchObject({ status: 403 })
  })
})

describe('reviewer sign-off', () => {
  it('records who approved an answer and when', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const [answer] = await replaceAnswers(
      acme,
      workspace.id,
      [
        {
          question: 'Do you enforce MFA?',
          domain: 'Access Control',
          body: 'Drafted from evidence.',
          coverage: 80,
          status: 'ready',
          approval: 'draft',
          source: 'deterministic',
          citations: [],
          unsupported: [],
        },
      ],
      harness.db,
    )
    expect(answer?.approval).toBe('draft')
    expect(answer?.approvedBy).toBeNull()

    const approved = await setAnswerApproval(acme, answer!.id, 'approved', harness.db)
    expect(approved.approval).toBe('approved')
    expect(approved.approvedBy).toBe(acme.userId)
    expect(approved.approvedAt).toBeInstanceOf(Date)
  })

  it('clears attribution when an answer is returned to draft', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const [answer] = await replaceAnswers(
      acme,
      workspace.id,
      [
        {
          question: 'Do you enforce MFA?',
          domain: 'Access Control',
          body: 'Drafted.',
          coverage: 80,
          status: 'ready',
          approval: 'draft',
          source: 'deterministic',
          citations: [],
          unsupported: [],
        },
      ],
      harness.db,
    )
    await setAnswerApproval(acme, answer!.id, 'approved', harness.db)
    const reset = await setAnswerApproval(acme, answer!.id, 'draft', harness.db)

    expect(reset.approvedBy).toBeNull()
    expect(reset.approvedAt).toBeNull()
  })

  it('preserves an approval when a re-draft produces identical text', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const draft = {
      question: 'Do you enforce MFA?',
      domain: 'Access Control',
      body: 'Drafted from evidence.',
      coverage: 80,
      status: 'ready' as const,
      approval: 'draft' as const,
      source: 'deterministic' as const,
      citations: [],
      unsupported: [],
    }
    const [first] = await replaceAnswers(acme, workspace.id, [draft], harness.db)
    await setAnswerApproval(acme, first!.id, 'approved', harness.db)

    // Re-drafting must not silently discard reviewer sign-off.
    const [again] = await replaceAnswers(acme, workspace.id, [draft], harness.db)
    expect(again?.approval).toBe('approved')
    expect(again?.approvedBy).toBe(acme.userId)
  })

  it('invalidates the approval when the re-drafted text changes', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const draft = {
      question: 'Do you enforce MFA?',
      domain: 'Access Control',
      body: 'Drafted from evidence.',
      coverage: 80,
      status: 'ready' as const,
      approval: 'draft' as const,
      source: 'deterministic' as const,
      citations: [],
      unsupported: [],
    }
    const [first] = await replaceAnswers(acme, workspace.id, [draft], harness.db)
    await setAnswerApproval(acme, first!.id, 'approved', harness.db)

    const [changed] = await replaceAnswers(
      acme,
      workspace.id,
      [{ ...draft, body: 'Different wording after new evidence was attached.' }],
      harness.db,
    )
    expect(changed?.approval).toBe('draft')
    expect(changed?.approvedBy).toBeNull()

    const audit = await listAudit(acme, 100, harness.db)
    expect(audit.some((entry) => entry.action === 'answers.approval_invalidated')).toBe(true)
  })

  it('refuses to approve another tenant answer', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    const [answer] = await replaceAnswers(
      acme,
      workspace.id,
      [
        {
          question: 'Do you enforce MFA?',
          domain: 'Access Control',
          body: 'Drafted.',
          coverage: 80,
          status: 'ready',
          approval: 'draft',
          source: 'deterministic',
          citations: [],
          unsupported: [],
        },
      ],
      harness.db,
    )

    await expect(setAnswerApproval(northwind, answer!.id, 'approved', harness.db)).rejects.toMatchObject({
      status: 404,
    })
    expect((await listAnswers(acme, workspace.id, harness.db))[0]?.approval).toBe('draft')
  })
})

describe('cascade behaviour', () => {
  it('removes evidence and answers when a workspace is deleted', async () => {
    const workspace = await createWorkspace(acme, { name: 'Acme review' }, harness.db)
    await addEvidence(acme, workspace.id, evidenceInput, harness.db)
    await deleteWorkspace({ ...acme, role: 'admin' }, workspace.id, harness.db)

    await expect(listEvidence(acme, workspace.id, harness.db)).rejects.toMatchObject({ status: 404 })
    expect(await listWorkspaces(acme, harness.db)).toHaveLength(0)
  })
})

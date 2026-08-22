import { describe, expect, it } from 'vitest'
import { seedAiVendors } from './aiGovernance'
import { seedEvidence } from './trustEngine'
import {
  createDefaultWorkspace,
  filenameForWorkspace,
  parseWorkspaceJson,
  serializeWorkspace,
  touchWorkspace,
  WORKSPACE_VERSION,
} from './workspace'

describe('workspace import/export', () => {
  it('serializes and imports a portable TrustDesk workspace', () => {
    const workspace = createDefaultWorkspace(new Date('2026-08-21T00:00:00Z'))
    const exported = serializeWorkspace(workspace)
    const imported = parseWorkspaceJson(exported, new Date('2026-08-22T00:00:00Z'))

    expect(imported.workspace.version).toBe(1)
    expect(imported.workspace.workspaceName).toBe('Acme Enterprise Security Review')
    expect(imported.workspace.evidence).toHaveLength(seedEvidence().length)
    expect(imported.workspace.aiVendors).toHaveLength(seedAiVendors().length)
    expect(imported.warnings).toEqual([])
  })

  it('preserves the timestamp the vault was actually saved with', () => {
    const workspace = createDefaultWorkspace(new Date('2026-08-21T00:00:00Z'))
    const imported = parseWorkspaceJson(serializeWorkspace(workspace), new Date('2026-08-22T00:00:00Z'))

    expect(imported.workspace.updatedAt).toBe('2026-08-21T00:00:00.000Z')
  })

  it('falls back to now when the stored timestamp is unusable', () => {
    const imported = parseWorkspaceJson(
      JSON.stringify({ version: WORKSPACE_VERSION, updatedAt: 'not-a-date' }),
      new Date('2026-08-22T00:00:00Z'),
    )
    expect(imported.workspace.updatedAt).toBe('2026-08-22T00:00:00.000Z')
  })

  it('keeps a deliberately emptied library empty instead of resurrecting the seed data', () => {
    const cleared = { ...createDefaultWorkspace(), evidence: [], aiVendors: [] }
    const reloaded = parseWorkspaceJson(serializeWorkspace(cleared))

    expect(reloaded.workspace.evidence).toEqual([])
    expect(reloaded.workspace.aiVendors).toEqual([])
  })

  it('seeds starter data only when the arrays are absent entirely', () => {
    const result = parseWorkspaceJson(JSON.stringify({ version: WORKSPACE_VERSION, workspaceName: 'Bare vault' }))

    expect(result.workspace.evidence).toHaveLength(seedEvidence().length)
    expect(result.workspace.aiVendors).toHaveLength(seedAiVendors().length)
    expect(result.warnings.join('\n')).toContain('No evidence array found')
    expect(result.warnings.join('\n')).toContain('No AI vendor array found')
  })

  it('dedupes imported records and keeps the file safe for local-first use', () => {
    const result = parseWorkspaceJson(
      JSON.stringify({
        version: WORKSPACE_VERSION,
        workspaceName: 'Pilot Vault',
        questionnaire: 'Do you require MFA?',
        evidence: [
          {
            id: '1',
            title: 'MFA Policy',
            source: 'IAM',
            category: 'Access Control',
            owner: 'Security',
            reviewedAt: '2026-08-01',
            body: 'All administrators require MFA.',
          },
          {
            id: '2',
            title: 'MFA Policy',
            source: 'IAM',
            category: 'Access Control',
            owner: 'Security',
            reviewedAt: '2026-08-01',
            body: 'All administrators require MFA.',
          },
        ],
        aiVendors: [
          {
            id: 'ai-1',
            name: 'Support Bot',
            owner: 'Support',
            useCase: 'Drafts support replies.',
            dataSensitivity: 'invalid',
            euExposure: true,
            customerImpact: true,
            hasDpa: false,
            humanReview: true,
            trainingOptOut: false,
            evidenceIds: ['ev-ai-001'],
          },
          {
            id: 'ai-2',
            name: 'Support Bot',
            owner: 'Support',
            useCase: 'Duplicate bot.',
            dataSensitivity: 'high',
            euExposure: true,
            customerImpact: true,
            hasDpa: true,
            humanReview: true,
            trainingOptOut: true,
            evidenceIds: [],
          },
        ],
      }),
    )

    expect(result.workspace.evidence).toHaveLength(1)
    expect(result.workspace.aiVendors).toHaveLength(1)
    expect(result.workspace.aiVendors[0]?.dataSensitivity).toBe('medium')
    expect(result.warnings.join('\n')).toContain('Dropped duplicate evidence')
    expect(result.warnings.join('\n')).toContain('Dropped duplicate AI system')
  })

  it('does not warn about capping when the file sits exactly on the limit', () => {
    const evidence = Array.from({ length: 75 }, (_, index) => ({
      id: `ev-${index}`,
      title: `Control ${index}`,
      source: 'Policy',
      category: 'Access Control',
      owner: 'Security',
      reviewedAt: '2026-08-01',
      body: `Unique control body number ${index}.`,
    }))
    const result = parseWorkspaceJson(JSON.stringify({ version: WORKSPACE_VERSION, evidence }))

    expect(result.workspace.evidence).toHaveLength(75)
    expect(result.warnings.join('\n')).not.toContain('capped')
  })

  it('caps and warns once the file exceeds the limit', () => {
    const evidence = Array.from({ length: 80 }, (_, index) => ({
      id: `ev-${index}`,
      title: `Control ${index}`,
      source: 'Policy',
      category: 'Access Control',
      owner: 'Security',
      reviewedAt: '2026-08-01',
      body: `Unique control body number ${index}.`,
    }))
    const result = parseWorkspaceJson(JSON.stringify({ version: WORKSPACE_VERSION, evidence }))

    expect(result.workspace.evidence).toHaveLength(75)
    expect(result.warnings.join('\n')).toContain('capped at 75')
  })

  it('creates stable filenames and touched workspace timestamps', () => {
    const workspace = touchWorkspace(
      {
        workspaceName: 'Northwind / Q3 Security Review!',
        questionnaire: 'Question?',
        evidence: [],
        aiVendors: [],
      },
      new Date('2026-08-23T12:00:00Z'),
    )

    expect(filenameForWorkspace(workspace, 'json')).toBe('northwind-q3-security-review-trustdesk-packet.json')
    expect(workspace.updatedAt).toBe('2026-08-23T12:00:00.000Z')
  })

  it('never emits a filename with a dangling separator', () => {
    const workspace = { ...createDefaultWorkspace(), workspaceName: `${'a'.repeat(53)} tail` }
    expect(filenameForWorkspace(workspace, 'md')).toBe(`${'a'.repeat(53)}-trustdesk-packet.md`)
  })

  it('falls back to a default filename when the name has no usable characters', () => {
    const workspace = { ...createDefaultWorkspace(), workspaceName: '///' }
    expect(filenameForWorkspace(workspace, 'json')).toBe('trustdesk-workspace-trustdesk-packet.json')
  })

  it('rejects malformed JSON clearly', () => {
    expect(() => parseWorkspaceJson('{not-json')).toThrow('not valid JSON')
  })

  it('rejects a non-object payload', () => {
    expect(() => parseWorkspaceJson('[1,2,3]')).toThrow('must contain a JSON object')
  })

  it('refuses a vault written by a newer TrustDesk rather than silently downgrading it', () => {
    expect(() => parseWorkspaceJson(JSON.stringify({ version: WORKSPACE_VERSION + 1 }))).toThrow(/newer TrustDesk/)
  })

  it('warns when a vault predates the current version', () => {
    const result = parseWorkspaceJson(JSON.stringify({ version: 0 }))
    expect(result.warnings.join('\n')).toContain('upgraded from v0')
  })

  it('warns when the version field is missing', () => {
    const result = parseWorkspaceJson(JSON.stringify({ workspaceName: 'Legacy vault' }))
    expect(result.warnings.join('\n')).toContain('no version field')
  })

  it('replaces an empty workspace name with a usable default', () => {
    const result = parseWorkspaceJson(JSON.stringify({ version: WORKSPACE_VERSION, workspaceName: '   ' }))
    expect(result.workspace.workspaceName).toBe('Imported TrustDesk Workspace')
  })

  it('drops non-string evidence ids instead of stringifying objects', () => {
    const result = parseWorkspaceJson(
      JSON.stringify({
        version: WORKSPACE_VERSION,
        aiVendors: [{ name: 'Bot', useCase: 'Drafts replies.', evidenceIds: ['ev-ai-001', { nope: true }, '', 42] }],
      }),
    )
    expect(result.workspace.aiVendors[0]?.evidenceIds).toEqual(['ev-ai-001'])
  })
})

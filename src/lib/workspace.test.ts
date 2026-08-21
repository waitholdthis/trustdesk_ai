import { describe, expect, it } from 'vitest'
import { seedAiVendors } from './aiGovernance'
import { seedEvidence } from './trustEngine'
import {
  createDefaultWorkspace,
  filenameForWorkspace,
  parseWorkspaceJson,
  serializeWorkspace,
  touchWorkspace,
} from './workspace'

describe('workspace import/export', () => {
  it('serializes and imports a portable TrustDesk workspace', () => {
    const workspace = createDefaultWorkspace(new Date('2026-08-21T00:00:00Z'))
    const exported = serializeWorkspace(workspace)
    const imported = parseWorkspaceJson(exported, new Date('2026-08-22T00:00:00Z'))

    expect(imported.workspace.version).toBe(1)
    expect(imported.workspace.workspaceName).toBe('Acme Enterprise Security Review')
    expect(imported.workspace.evidence).toHaveLength(seedEvidence().length)
    expect(imported.workspace.aiVendors).toHaveLength(seedAiVendors.length)
    expect(imported.workspace.updatedAt).toBe('2026-08-22T00:00:00.000Z')
  })

  it('dedupes imported records and keeps the file safe for local-first use', () => {
    const result = parseWorkspaceJson(
      JSON.stringify({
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
    expect(result.workspace.aiVendors[0].dataSensitivity).toBe('medium')
    expect(result.warnings.join('\n')).toContain('Dropped duplicate evidence')
    expect(result.warnings.join('\n')).toContain('Dropped duplicate AI system')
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

  it('rejects malformed JSON clearly', () => {
    expect(() => parseWorkspaceJson('{not-json')).toThrow('not valid JSON')
  })
})

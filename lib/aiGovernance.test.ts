import { describe, expect, it } from 'vitest'
import { assessAiVendors, buildGovernancePacket, exportGovernanceMarkdown, seedAiVendors } from './aiGovernance'

describe('aiGovernance', () => {
  it('scores AI vendor governance risk and missing controls', () => {
    const assessments = assessAiVendors(seedAiVendors())
    const salesAnalyzer = assessments.find((vendor) => vendor.name === 'Sales Call Analyzer')

    expect(assessments).toHaveLength(3)
    expect(salesAnalyzer?.riskBand).toBe('Critical')
    expect(salesAnalyzer?.missingControls).toContain('DPA / vendor contract evidence')
    expect(salesAnalyzer?.obligations.some((item) => item.includes('EU AI Act'))).toBe(true)
  })

  it('builds a governance packet for executives', () => {
    const packet = buildGovernancePacket(assessAiVendors(seedAiVendors()))

    expect(packet.total).toBe(3)
    expect(packet.euExposed).toBe(2)
    expect(packet.missingControls).toBeGreaterThan(0)
    expect(packet.averageRisk).toBeGreaterThan(0)
  })

  it('reports an empty register without dividing by zero', () => {
    expect(buildGovernancePacket([])).toEqual({
      total: 0,
      critical: 0,
      high: 0,
      missingControls: 0,
      euExposed: 0,
      averageRisk: 0,
    })
  })

  it('returns a fresh seed copy so callers cannot mutate the shared register', () => {
    const first = seedAiVendors()
    expect(first[0]).not.toBe(seedAiVendors()[0])

    const target = first[0]
    if (target) {
      target.name = 'mutated'
      target.evidenceIds.push('injected')
    }
    expect(seedAiVendors()[0]?.name).toBe('Support Copilot')
    expect(seedAiVendors()[0]?.evidenceIds).not.toContain('injected')
  })
})

describe('exportGovernanceMarkdown', () => {
  it('exports the register with obligations and missing controls', () => {
    const markdown = exportGovernanceMarkdown(assessAiVendors(seedAiVendors()))

    expect(markdown).toContain('## AI Governance Register')
    expect(markdown).toContain('### Sales Call Analyzer')
    expect(markdown).toContain('Risk: Critical')
    expect(markdown).toContain('Missing controls:')
    expect(markdown).toContain('- DPA / vendor contract evidence')
    expect(markdown).toContain('EU-exposed systems: 2')
  })

  it('states plainly when nothing is registered', () => {
    const markdown = exportGovernanceMarkdown([])
    expect(markdown).toContain('No AI systems are registered yet.')
    expect(markdown).toContain('AI systems: 0')
  })
})

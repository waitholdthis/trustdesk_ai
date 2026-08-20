import { describe, expect, it } from 'vitest'
import { assessAiVendors, buildGovernancePacket, seedAiVendors } from './aiGovernance'

describe('aiGovernance', () => {
  it('scores AI vendor governance risk and missing controls', () => {
    const assessments = assessAiVendors(seedAiVendors)
    const salesAnalyzer = assessments.find((vendor) => vendor.name === 'Sales Call Analyzer')

    expect(assessments).toHaveLength(3)
    expect(salesAnalyzer?.riskBand).toBe('Critical')
    expect(salesAnalyzer?.missingControls).toContain('DPA / vendor contract evidence')
    expect(salesAnalyzer?.obligations.some((item) => item.includes('EU AI Act'))).toBe(true)
  })

  it('builds a governance packet for executives', () => {
    const packet = buildGovernancePacket(assessAiVendors(seedAiVendors))

    expect(packet.total).toBe(3)
    expect(packet.euExposed).toBe(2)
    expect(packet.missingControls).toBeGreaterThan(0)
    expect(packet.averageRisk).toBeGreaterThan(0)
  })
})

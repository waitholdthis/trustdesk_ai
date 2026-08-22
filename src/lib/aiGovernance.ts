export type AiVendor = {
  id: string
  name: string
  owner: string
  useCase: string
  dataSensitivity: 'low' | 'medium' | 'high'
  euExposure: boolean
  customerImpact: boolean
  hasDpa: boolean
  humanReview: boolean
  trainingOptOut: boolean
  evidenceIds: string[]
}

export type AiVendorAssessment = AiVendor & {
  riskScore: number
  riskBand: 'Low' | 'Moderate' | 'High' | 'Critical'
  obligations: string[]
  missingControls: string[]
  nextAction: string
}

const defaultAiVendors: AiVendor[] = [
  {
    id: 'ai-001',
    name: 'Support Copilot',
    owner: 'Customer Success',
    useCase: 'Drafts support replies from help-center and ticket context before agent review.',
    dataSensitivity: 'medium',
    euExposure: true,
    customerImpact: true,
    hasDpa: true,
    humanReview: true,
    trainingOptOut: true,
    evidenceIds: ['ev-ai-001', 'ev-enc-001'],
  },
  {
    id: 'ai-002',
    name: 'Sales Call Analyzer',
    owner: 'Revenue Ops',
    useCase: 'Summarizes sales calls and extracts MEDDICC qualification notes.',
    dataSensitivity: 'high',
    euExposure: true,
    customerImpact: false,
    hasDpa: false,
    humanReview: true,
    trainingOptOut: false,
    evidenceIds: ['ev-ai-001'],
  },
  {
    id: 'ai-003',
    name: 'Engineering Code Assistant',
    owner: 'Engineering',
    useCase: 'Assists developers with code generation and debugging in non-production contexts.',
    dataSensitivity: 'medium',
    euExposure: false,
    customerImpact: false,
    hasDpa: true,
    humanReview: true,
    trainingOptOut: true,
    evidenceIds: ['ev-ai-001', 'ev-mfa-001'],
  },
]

/** Returns a fresh copy so seeded records can never be mutated across workspaces. */
export function seedAiVendors(): AiVendor[] {
  return defaultAiVendors.map((vendor) => ({ ...vendor, evidenceIds: [...vendor.evidenceIds] }))
}

export function assessAiVendors(vendors: AiVendor[]): AiVendorAssessment[] {
  return vendors.map((vendor) => {
    const missingControls: string[] = []
    let riskScore = 12

    if (vendor.dataSensitivity === 'medium') riskScore += 18
    if (vendor.dataSensitivity === 'high') riskScore += 32
    if (vendor.euExposure) riskScore += 18
    if (vendor.customerImpact) riskScore += 16
    if (!vendor.hasDpa) {
      riskScore += 14
      missingControls.push('DPA / vendor contract evidence')
    }
    if (!vendor.humanReview) {
      riskScore += 18
      missingControls.push('Human review and accountability control')
    }
    if (!vendor.trainingOptOut) {
      riskScore += 13
      missingControls.push('Customer-data training opt-out confirmation')
    }
    if (vendor.evidenceIds.length < 2) {
      riskScore += 9
      missingControls.push('Second approved evidence citation')
    }

    const clamped = Math.min(100, riskScore)
    const riskBand = clamped >= 80 ? 'Critical' : clamped >= 62 ? 'High' : clamped >= 38 ? 'Moderate' : 'Low'
    const obligations = buildObligations(vendor)
    const [firstGap] = missingControls
    const nextAction = firstGap
      ? `Block external reliance until ${firstGap.toLowerCase()} is attached.`
      : riskBand === 'Low'
        ? 'Approve for standard monitoring and quarterly evidence review.'
        : 'Approve with named owner, quarterly review, and customer-facing AI trust-center note.'

    return {
      ...vendor,
      riskScore: clamped,
      riskBand,
      obligations,
      missingControls,
      nextAction,
    }
  })
}

export function buildGovernancePacket(assessments: AiVendorAssessment[]) {
  const critical = assessments.filter((assessment) => assessment.riskBand === 'Critical').length
  const high = assessments.filter((assessment) => assessment.riskBand === 'High').length
  const missingControls = assessments.reduce((count, assessment) => count + assessment.missingControls.length, 0)
  const euExposed = assessments.filter((assessment) => assessment.euExposure).length
  const averageRisk = assessments.length
    ? Math.round(assessments.reduce((sum, assessment) => sum + assessment.riskScore, 0) / assessments.length)
    : 0
  return { total: assessments.length, critical, high, missingControls, euExposed, averageRisk }
}

export function exportGovernanceMarkdown(assessments: AiVendorAssessment[]): string {
  const packet = buildGovernancePacket(assessments)
  const header = [
    '## AI Governance Register',
    '',
    `AI systems: ${packet.total}`,
    `Average risk: ${packet.averageRisk}`,
    `EU-exposed systems: ${packet.euExposed}`,
    `High/Critical systems: ${packet.high + packet.critical}`,
    `Missing controls: ${packet.missingControls}`,
  ].join('\n')

  if (!assessments.length) {
    return `${header}\n\nNo AI systems are registered yet.\n`
  }

  const body = assessments
    .map((vendor) => {
      const sections = [
        `### ${vendor.name}`,
        `Owner: ${vendor.owner}`,
        `Risk: ${vendor.riskBand} (${vendor.riskScore})`,
        `Use case: ${vendor.useCase}`,
        `Next action: ${vendor.nextAction}`,
        '',
        'Obligations:',
        vendor.obligations.map((obligation) => `- ${obligation}`).join('\n'),
      ]
      if (vendor.missingControls.length) {
        sections.push('', 'Missing controls:', vendor.missingControls.map((control) => `- ${control}`).join('\n'))
      }
      return sections.join('\n')
    })
    .join('\n\n')

  return `${header}\n\n${body}\n`
}

function buildObligations(vendor: AiVendor): string[] {
  const obligations = ['Maintain AI system owner, purpose, evidence, and review history.']
  if (vendor.euExposure) obligations.push('Map EU AI Act role/exposure and keep AI-literacy plus governance evidence ready.')
  if (vendor.dataSensitivity === 'high') obligations.push('Document data minimization, retention, DPA, and confidential-data handling.')
  if (vendor.customerImpact) obligations.push('Preserve human oversight, accuracy review, and customer-impact escalation workflow.')
  if (!vendor.trainingOptOut) obligations.push('Confirm whether vendor trains on submitted customer or confidential data.')
  return obligations
}

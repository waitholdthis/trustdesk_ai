export type Evidence = {
  id: string
  title: string
  source: string
  category: string
  owner: string
  reviewedAt: string
  body: string
}

export type QuestionnaireItem = {
  id: string
  question: string
  domain: string
}

export type Answer = {
  id: string
  question: string
  domain: string
  answer: string
  confidence: number
  status: 'ready' | 'review' | 'blocked'
  citations: Evidence[]
  missing: string[]
}

const domainKeywords: Record<string, string[]> = {
  'Access Control': ['access', 'mfa', 'password', 'identity', 'sso', 'least privilege', 'privilege', 'admin'],
  Encryption: ['encrypt', 'encryption', 'tls', 'at rest', 'in transit', 'key', 'kms', 'secrets'],
  'Incident Response': ['incident', 'breach', 'response', 'notify', 'notification', 'postmortem'],
  'Data Privacy': ['privacy', 'personal data', 'pii', 'retention', 'delete', 'gdpr', 'ccpa', 'processor'],
  'Business Continuity': ['backup', 'restore', 'recovery', 'rto', 'rpo', 'continuity', 'disaster'],
  'AI Governance': ['ai', 'model', 'prompt', 'training data', 'hallucination', 'human review', 'eu ai act'],
  'Vendor Risk': ['vendor', 'subprocessor', 'supplier', 'third party', 'dpa', 'soc 2'],
  'Secure SDLC': ['code', 'sdlc', 'scan', 'vulnerability', 'pen test', 'dependency', 'change management'],
}

const defaultEvidence: Evidence[] = [
  {
    id: 'ev-mfa-001',
    title: 'Access control standard',
    source: 'Security Policy / IAM',
    category: 'Access Control',
    owner: 'Security',
    reviewedAt: '2026-08-01',
    body: 'All production systems require SSO, MFA, role-based access control, quarterly access reviews, and least-privilege administrator approval.',
  },
  {
    id: 'ev-enc-001',
    title: 'Encryption baseline',
    source: 'Platform Architecture',
    category: 'Encryption',
    owner: 'Engineering',
    reviewedAt: '2026-08-03',
    body: 'Customer data is encrypted in transit using TLS 1.2+ and encrypted at rest with managed keys. Secrets are stored in a dedicated secret manager.',
  },
  {
    id: 'ev-ir-001',
    title: 'Incident response playbook',
    source: 'IR Runbook',
    category: 'Incident Response',
    owner: 'Security',
    reviewedAt: '2026-07-26',
    body: 'The incident response process defines severity levels, triage owners, containment steps, customer notification workflow, and post-incident review.',
  },
  {
    id: 'ev-ai-001',
    title: 'AI use and human review control',
    source: 'AI Governance Policy',
    category: 'AI Governance',
    owner: 'Legal + Product',
    reviewedAt: '2026-08-07',
    body: 'AI-assisted outputs are logged, reviewed by accountable humans before external reliance, and blocked from training on customer confidential data by default.',
  },
  {
    id: 'ev-backup-001',
    title: 'Backup and restore operating note',
    source: 'SRE Handbook',
    category: 'Business Continuity',
    owner: 'SRE',
    reviewedAt: '2026-07-31',
    body: 'Production databases run daily encrypted backups. Restore drills are performed quarterly with documented RTO and RPO results.',
  },
]

export const sampleQuestionnaire = `Do you enforce MFA for administrative access?
Is customer data encrypted in transit and at rest?
Describe your incident response and customer notification process.
Do you use AI systems, and how are AI outputs governed before customer impact?
How often do you test backup restoration?
Do you maintain a list of subprocessors and vendor risk reviews?`

export function seedEvidence(): Evidence[] {
  return defaultEvidence
}

export function parseQuestionnaire(input: string): QuestionnaireItem[] {
  return input
    .split(/\n|\r|\?|•|- /)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((question, index) => ({
      id: `q-${index + 1}`,
      question: question.endsWith('?') ? question : `${question}?`,
      domain: classifyDomain(question),
    }))
}

export function classifyDomain(question: string): string {
  const q = question.toLowerCase()
  let best = { domain: 'General Security', score: 0 }
  for (const [domain, keywords] of Object.entries(domainKeywords)) {
    const score = keywords.reduce((acc, keyword) => acc + (q.includes(keyword) ? 1 : 0), 0)
    if (score > best.score) best = { domain, score }
  }
  return best.domain
}

export function answerQuestionnaire(input: string, evidence: Evidence[]): Answer[] {
  return parseQuestionnaire(input).map((item) => answerItem(item, evidence))
}

export function answerItem(item: QuestionnaireItem, evidence: Evidence[]): Answer {
  const terms = importantTerms(item.question)
  const ranked = evidence
    .map((ev) => {
      const haystack = `${ev.title} ${ev.category} ${ev.body}`.toLowerCase()
      const termHits = terms.filter((term) => haystack.includes(term)).length
      const domainBoost = ev.category === item.domain ? 3 : 0
      return { ev, score: termHits + domainBoost }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  const citations = ranked.slice(0, 3).map((entry) => entry.ev)
  const confidence = Math.min(98, Math.round((ranked[0]?.score ?? 0) * 18 + citations.length * 8))
  const missing = citations.length === 0 ? [`Add approved evidence for ${item.domain}`] : []
  if (item.domain === 'Vendor Risk' && !citations.some((ev) => ev.category === 'Vendor Risk')) {
    missing.push('Attach current subprocessor list and vendor review cadence')
  }

  const status: Answer['status'] = missing.length > 0 ? 'blocked' : confidence >= 70 ? 'ready' : 'review'
  const citationLine = citations.length
    ? citations.map((ev) => `${ev.title} (${ev.source}, reviewed ${ev.reviewedAt})`).join('; ')
    : 'No approved evidence attached.'

  return {
    id: item.id,
    question: item.question,
    domain: item.domain,
    confidence,
    status,
    citations,
    missing,
    answer:
      citations.length > 0
        ? `Yes. Based on approved ${item.domain.toLowerCase()} evidence, we maintain documented controls covering this requirement. Evidence: ${citationLine}.`
        : `This question needs review before sending. TrustDesk could not find approved evidence for ${item.domain.toLowerCase()} in the current library.`,
  }
}

export function buildExecutivePacket(answers: Answer[]) {
  const ready = answers.filter((a) => a.status === 'ready').length
  const review = answers.filter((a) => a.status === 'review').length
  const blocked = answers.filter((a) => a.status === 'blocked').length
  const avgConfidence = answers.length ? Math.round(answers.reduce((sum, a) => sum + a.confidence, 0) / answers.length) : 0
  const domains = Array.from(new Set(answers.map((a) => a.domain)))
  return { ready, review, blocked, avgConfidence, domains }
}

export function exportMarkdown(answers: Answer[]): string {
  const packet = buildExecutivePacket(answers)
  return `# TrustDesk AI Response Packet\n\nReady: ${packet.ready}\nReview: ${packet.review}\nBlocked: ${packet.blocked}\nAverage confidence: ${packet.avgConfidence}%\nDomains: ${packet.domains.join(', ')}\n\n${answers
    .map(
      (a) =>
        `## ${a.question}\nDomain: ${a.domain}\nStatus: ${a.status}\nConfidence: ${a.confidence}%\n\n${a.answer}\n\nCitations:\n${a.citations.map((c) => `- ${c.id}: ${c.title} — ${c.source}`).join('\n') || '- Missing'}\n${a.missing.length ? `\nMissing evidence:\n${a.missing.map((m) => `- ${m}`).join('\n')}\n` : ''}`,
    )
    .join('\n')}`
}

function importantTerms(question: string): string[] {
  const stop = new Set(['the', 'and', 'are', 'you', 'your', 'with', 'for', 'how', 'what', 'does', 'have', 'that', 'this', 'from', 'into', 'use'])
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word))
}

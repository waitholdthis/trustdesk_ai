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
  /** Share of the question's meaningful terms that the cited evidence actually mentions (0-100). */
  coverage: number
  status: 'ready' | 'review' | 'blocked'
  citations: Evidence[]
  missing: string[]
  /** Question terms no cited evidence mentions. These are what a reviewer must confirm. */
  unsupported: string[]
}

export const GENERAL_DOMAIN = 'General Security'
export const MAX_CITATIONS = 3
/** Coverage at or above this is queued for reviewer sign-off rather than further research. */
export const READY_COVERAGE = 60

const DOMAIN_BOOST = 3
const EXCERPT_LENGTH = 220
const MIN_TERM_LENGTH = 2
const MIN_STEM_LENGTH = 3
/** Evidence outside the question's domain must match more than one term to be worth citing. */
const MIN_OFF_DOMAIN_MATCHES = 2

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

// Keywords match on word boundaries so "ai" no longer fires on "email"/"maintain" and "code" no
// longer fires on "encode". The optional plural keeps "dpa" matching "DPAs".
const domainMatchers = Object.entries(domainKeywords).map(([domain, keywords]) => ({
  domain,
  patterns: keywords.map((keyword) => new RegExp(`\\b${escapeRegExp(keyword)}(?:e?s)?\\b`, 'i')),
}))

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

/** Returns a fresh copy so seeded records can never be mutated across workspaces. */
export function seedEvidence(): Evidence[] {
  return defaultEvidence.map((entry) => ({ ...entry }))
}

export function parseQuestionnaire(input: string): QuestionnaireItem[] {
  const questions: string[] = []
  for (const line of input.split(/\r?\n/)) {
    for (const fragment of splitLineIntoQuestions(line)) {
      const question = normalizeQuestion(fragment)
      if (question) questions.push(question)
    }
  }
  return questions.map((question, index) => ({
    id: `q-${index + 1}`,
    question,
    domain: classifyDomain(question),
  }))
}

export function classifyDomain(text: string): string {
  let bestDomain = GENERAL_DOMAIN
  let bestScore = 0
  for (const { domain, patterns } of domainMatchers) {
    let score = 0
    for (const pattern of patterns) {
      if (pattern.test(text)) score += 1
    }
    if (score > bestScore) {
      bestDomain = domain
      bestScore = score
    }
  }
  return bestDomain
}

export type EvidenceIndex = Map<string, Set<string>>

export function buildEvidenceIndex(evidence: Evidence[]): EvidenceIndex {
  return new Map(evidence.map((entry) => [entry.id, new Set(termsOf(searchableText(entry)))]))
}

export function answerQuestionnaire(input: string, evidence: Evidence[]): Answer[] {
  const index = buildEvidenceIndex(evidence)
  return parseQuestionnaire(input).map((item) => answerItem(item, evidence, index))
}

export function answerItem(item: QuestionnaireItem, evidence: Evidence[], index = buildEvidenceIndex(evidence)): Answer {
  const { stems: terms, display } = questionTerms(item.question)
  const ranked = evidence
    .map((entry) => {
      const entryTerms = index.get(entry.id) ?? new Set(termsOf(searchableText(entry)))
      const matched = terms.filter((term) => entryTerms.has(term))
      const domainMatch = entry.category === item.domain
      return { entry, matched, domainMatch, score: matched.length + (domainMatch ? DOMAIN_BOOST : 0) }
    })
    .filter((candidate) => candidate.domainMatch || candidate.matched.length >= MIN_OFF_DOMAIN_MATCHES)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CITATIONS)

  const citations = ranked.map((candidate) => candidate.entry)
  const supported = new Set(ranked.flatMap((candidate) => candidate.matched))
  // Reported as the reviewer typed them; stems exist for matching, not for reading.
  const unsupported = terms.filter((term) => !supported.has(term)).map((term) => display.get(term) ?? term)
  const coverage = terms.length === 0 ? 0 : Math.round((supported.size / terms.length) * 100)

  const missing: string[] = []
  if (citations.length === 0) {
    missing.push(`Add approved evidence for ${item.domain}`)
  } else if (!ranked.some((candidate) => candidate.domainMatch)) {
    missing.push(`Attach approved ${item.domain} evidence — cited records come from other control areas`)
  }

  const status: Answer['status'] = missing.length > 0 ? 'blocked' : coverage >= READY_COVERAGE ? 'ready' : 'review'

  return {
    id: item.id,
    question: item.question,
    domain: item.domain,
    coverage,
    status,
    citations,
    missing,
    unsupported,
    answer: draftAnswer(item, citations, unsupported),
  }
}

export function buildExecutivePacket(answers: Answer[]) {
  const ready = answers.filter((answer) => answer.status === 'ready').length
  const review = answers.filter((answer) => answer.status === 'review').length
  const blocked = answers.filter((answer) => answer.status === 'blocked').length
  const avgCoverage = answers.length
    ? Math.round(answers.reduce((sum, answer) => sum + answer.coverage, 0) / answers.length)
    : 0
  const domains = Array.from(new Set(answers.map((answer) => answer.domain)))
  return { ready, review, blocked, avgCoverage, domains }
}

export function exportMarkdown(answers: Answer[]): string {
  const packet = buildExecutivePacket(answers)
  const header = [
    '# TrustDesk AI Response Packet',
    '',
    'Every answer below is drafted from approved evidence and needs human sign-off before it reaches a buyer.',
    '',
    `Ready for sign-off: ${packet.ready}`,
    `Needs research: ${packet.review}`,
    `Blocked: ${packet.blocked}`,
    `Average evidence coverage: ${packet.avgCoverage}%`,
    `Domains: ${packet.domains.join(', ')}`,
  ].join('\n')

  const body = answers
    .map((answer) => {
      const sections = [
        `## ${answer.question}`,
        `Domain: ${answer.domain}`,
        `Status: ${answer.status}`,
        `Evidence coverage: ${answer.coverage}%`,
        '',
        answer.answer,
        '',
        'Citations:',
        answer.citations.map((citation) => `- ${citation.id}: ${citation.title} — ${citation.source}`).join('\n') || '- Missing',
      ]
      if (answer.unsupported.length) {
        sections.push('', 'Not addressed by cited evidence:', answer.unsupported.map((term) => `- ${term}`).join('\n'))
      }
      if (answer.missing.length) {
        sections.push('', 'Missing evidence:', answer.missing.map((gap) => `- ${gap}`).join('\n'))
      }
      return sections.join('\n')
    })
    .join('\n\n')

  return `${header}\n\n${body}\n`
}

export function importantTerms(question: string): string[] {
  return questionTerms(question).stems
}

/**
 * How much of a question the given supporting text actually addresses. Shared by the
 * deterministic drafter and the Claude drafter so "coverage" means the same thing on a
 * packet regardless of which engine produced the answer.
 */
export function measureCoverage(
  question: string,
  supportingText: string,
): { coverage: number; unsupported: string[] } {
  const { stems, display } = questionTerms(question)
  if (stems.length === 0) return { coverage: 0, unsupported: [] }
  const supporting = new Set(termsOf(supportingText))
  const missed = stems.filter((term) => !supporting.has(term))
  return {
    coverage: Math.round(((stems.length - missed.length) / stems.length) * 100),
    unsupported: missed.map((term) => display.get(term) ?? term),
  }
}

type QuestionTerms = {
  /** Stemmed terms used for matching. */
  stems: string[]
  /** Stem -> the word the reviewer actually wrote, for anything shown in the UI. */
  display: Map<string, string>
}

function questionTerms(question: string): QuestionTerms {
  const display = new Map<string, string>()
  const stems: string[] = []
  for (const word of tokenize(question)) {
    if (word.length < MIN_TERM_LENGTH) continue
    const term = stem(word)
    if (stopWords.has(term) || display.has(term)) continue
    display.set(term, word)
    stems.push(term)
  }
  return { stems, display }
}

const bulletPrefix = /^\s*(?:[-*•‣·]|\(?\d+[.)])\s+/

/**
 * Splits a line only after a question mark, so a mid-sentence " - " no longer cuts a question in
 * half. Each fragment keeps its own trailing "?".
 */
function splitLineIntoQuestions(line: string): string[] {
  return (line.match(/[^?]+\??/g) ?? []).map((fragment) => fragment.trim()).filter(Boolean)
}

/** Appends "?" only when the text has no terminal punctuation, so imperatives keep their period. */
function normalizeQuestion(fragment: string): string {
  const text = fragment.replace(bulletPrefix, '').trim()
  if (!text) return ''
  return /[?.!:]$/.test(text) ? text : `${text}?`
}

/**
 * Quotes the approved evidence instead of asserting a conclusion. Term overlap is not entailment,
 * so the drafter must never manufacture a "Yes" the evidence does not actually support.
 */
function draftAnswer(item: QuestionnaireItem, citations: Evidence[], unsupported: string[]): string {
  const domain = item.domain.toLowerCase()
  const primary = citations[0]
  if (!primary) {
    return `No approved ${domain} evidence matches this question. TrustDesk does not draft answers it cannot cite — attach approved evidence, then regenerate.`
  }

  const supporting = citations
    .slice(1)
    .map((citation) => `${citation.title} (${citation.source})`)
    .join('; ')

  return [
    `Drafted from approved ${domain} evidence — confirm accuracy before sending.`,
    `${primary.title} (${primary.source}, reviewed ${primary.reviewedAt}) states: "${excerpt(primary.body)}"`,
    supporting ? `Supporting evidence: ${supporting}.` : '',
    unsupported.length
      ? `Reviewer check: the cited evidence does not address ${formatList(unsupported)}. Confirm or amend before this goes to the buyer.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

function excerpt(body: string): string {
  const text = body.trim()
  if (text.length <= EXCERPT_LENGTH) return text
  const cut = text.slice(0, EXCERPT_LENGTH)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

function formatList(values: string[]): string {
  if (values.length <= 1) return values.join('')
  return `${values.slice(0, -1).join(', ')} and ${values[values.length - 1]}`
}

function searchableText(entry: Evidence): string {
  return `${entry.title} ${entry.category} ${entry.body}`
}

function termsOf(text: string): string[] {
  return tokenize(text)
    .filter((word) => word.length >= MIN_TERM_LENGTH)
    .map(stem)
    .filter((word) => !stopWords.has(word))
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
}

// Trailing 'e' is stripped last so "restoration" and "restore" both reduce to "restor".
const suffixes = ['ations', 'ation', 'ions', 'ion', 'ing', 'ed', 'es', 's', 'e']

/**
 * Deliberately crude, but applied identically to questions and evidence so both sides agree.
 * It under-matches rather than over-matches: a miss costs coverage, which pushes an answer toward
 * "review" — the safe direction for a compliance packet.
 */
function stem(word: string): string {
  let current = word
  let changed = true
  while (changed) {
    changed = false
    if (current.length - 3 >= MIN_STEM_LENGTH && current.endsWith('ies')) {
      current = `${current.slice(0, -3)}y`
      changed = true
      continue
    }
    for (const suffix of suffixes) {
      if (current.endsWith(suffix) && current.length - suffix.length >= MIN_STEM_LENGTH) {
        current = current.slice(0, -suffix.length)
        changed = true
        break
      }
    }
  }
  return current
}

const stopWords = new Set(
  [
    'a', 'about', 'all', 'also', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'been', 'being', 'below', 'both', 'but',
    'by', 'can', 'confirm', 'could', 'describe', 'detail', 'did', 'do', 'does', 'done', 'each', 'explain', 'for',
    'from', 'had', 'has', 'have', 'here', 'how', 'if', 'in', 'include', 'indicate', 'into', 'is', 'it', 'its', 'list',
    'may', 'might', 'more', 'most', 'must', 'of', 'on', 'or', 'other', 'our', 'outline', 'per', 'please', 'provide',
    'shall', 'should', 'so', 'some', 'specify', 'such', 'summarize', 'than', 'that', 'the', 'their', 'them', 'then',
    'there', 'these', 'they', 'this', 'those', 'to', 'use', 'via', 'was', 'we', 'were', 'what', 'when', 'where',
    'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
  ].map(stem),
)

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

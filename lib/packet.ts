import { seedAiVendors, type AiVendor } from './aiGovernance'
import { GENERAL_DOMAIN, sampleQuestionnaire, seedEvidence, type Evidence } from './trustEngine'

export const WORKSPACE_VERSION = 1
export const WORKSPACE_STORAGE_KEY = 'trustdesk-ai-workspace-v1'

export type TrustDeskWorkspace = {
  version: typeof WORKSPACE_VERSION
  workspaceName: string
  questionnaire: string
  evidence: Evidence[]
  aiVendors: AiVendor[]
  updatedAt: string
}

export type ImportResult = {
  workspace: TrustDeskWorkspace
  warnings: string[]
}

const MAX_EVIDENCE = 75
const MAX_VENDORS = 50
const MAX_TEXT_LENGTH = 20_000

export function createDefaultWorkspace(now = new Date()): TrustDeskWorkspace {
  return {
    version: WORKSPACE_VERSION,
    workspaceName: 'Acme Enterprise Security Review',
    questionnaire: sampleQuestionnaire,
    evidence: seedEvidence(),
    aiVendors: seedAiVendors(),
    updatedAt: now.toISOString(),
  }
}

export function touchWorkspace(workspace: Omit<TrustDeskWorkspace, 'updatedAt' | 'version'>, now = new Date()): TrustDeskWorkspace {
  return {
    ...workspace,
    version: WORKSPACE_VERSION,
    updatedAt: now.toISOString(),
  }
}

export function serializeWorkspace(workspace: TrustDeskWorkspace): string {
  return `${JSON.stringify(workspace, null, 2)}\n`
}

export function parseWorkspaceJson(rawJson: string, now = new Date()): ImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error('Import failed: the selected file is not valid JSON.')
  }

  if (!isRecord(parsed)) {
    throw new Error('Import failed: workspace file must contain a JSON object.')
  }

  const warnings: string[] = []
  checkVersion(parsed.version, warnings)

  const workspaceName = coerceText(parsed.workspaceName, 'Imported TrustDesk Workspace', 96, warnings, 'workspaceName')
  const questionnaire = coerceText(parsed.questionnaire, sampleQuestionnaire, MAX_TEXT_LENGTH, warnings, 'questionnaire')

  // An absent array means "seed the starter data"; an empty array means the operator deliberately
  // cleared the library, and must stay empty across a reload.
  const importedEvidence = coerceEvidenceArray(parsed.evidence, warnings)
  if (importedEvidence === undefined) warnings.push('No evidence array found; seeded starter evidence was used.')
  const evidence = capRecords(
    importedEvidence === undefined ? seedEvidence() : dedupeEvidence(importedEvidence, warnings),
    MAX_EVIDENCE,
    `Evidence was capped at ${MAX_EVIDENCE} records for browser performance.`,
    warnings,
  )

  const importedVendors = coerceVendorArray(parsed.aiVendors, warnings)
  if (importedVendors === undefined) warnings.push('No AI vendor array found; seeded starter AI register was used.')
  const aiVendors = capRecords(
    importedVendors === undefined ? seedAiVendors() : dedupeVendors(importedVendors, warnings),
    MAX_VENDORS,
    `AI register was capped at ${MAX_VENDORS} systems for browser performance.`,
    warnings,
  )

  return {
    workspace: {
      version: WORKSPACE_VERSION,
      workspaceName,
      questionnaire,
      evidence,
      aiVendors,
      // Preserved from the file so "last saved" reports when the vault was really saved.
      updatedAt: coerceTimestamp(parsed.updatedAt, now),
    },
    warnings,
  }
}

export function filenameForWorkspace(workspace: TrustDeskWorkspace, extension: 'json' | 'md'): string {
  const slug =
    workspace.workspaceName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 54)
      .replace(/-+$/, '') || 'trustdesk-workspace'
  return `${slug}-trustdesk-packet.${extension}`
}

function checkVersion(value: unknown, warnings: string[]): void {
  if (value === undefined || value === null) {
    warnings.push('Workspace file has no version field; it was read as version 1.')
    return
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    warnings.push('Workspace version was unreadable; the file was read as version 1.')
    return
  }
  if (value > WORKSPACE_VERSION) {
    throw new Error(
      `Import failed: this vault was saved by a newer TrustDesk (v${value}). Update TrustDesk, or export the vault again from the version that created it.`,
    )
  }
  if (value < WORKSPACE_VERSION) {
    warnings.push(`Workspace was upgraded from v${value} to v${WORKSPACE_VERSION}.`)
  }
}

function capRecords<T>(records: T[], max: number, message: string, warnings: string[]): T[] {
  if (records.length <= max) return records
  warnings.push(message)
  return records.slice(0, max)
}

function coerceEvidenceArray(value: unknown, warnings: string[]): Evidence[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap((entry, index) => {
    if (!isRecord(entry)) {
      warnings.push(`Skipped evidence row ${index + 1}: not an object.`)
      return []
    }
    const title = coerceText(entry.title, '', 120, warnings, `evidence[${index}].title`)
    const body = coerceText(entry.body, '', MAX_TEXT_LENGTH, warnings, `evidence[${index}].body`)
    if (!title || !body) {
      warnings.push(`Skipped evidence row ${index + 1}: title and body are required.`)
      return []
    }
    return [
      {
        id: coerceText(entry.id, `ev-import-${index + 1}`, 80, warnings, `evidence[${index}].id`),
        title,
        source: coerceText(entry.source, 'Imported evidence', 120, warnings, `evidence[${index}].source`),
        category: coerceText(entry.category, GENERAL_DOMAIN, 80, warnings, `evidence[${index}].category`),
        owner: coerceText(entry.owner, 'Security', 80, warnings, `evidence[${index}].owner`),
        reviewedAt: coerceDate(entry.reviewedAt),
        body,
      },
    ]
  })
}

function coerceVendorArray(value: unknown, warnings: string[]): AiVendor[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap((entry, index) => {
    if (!isRecord(entry)) {
      warnings.push(`Skipped AI system row ${index + 1}: not an object.`)
      return []
    }
    const name = coerceText(entry.name, '', 120, warnings, `aiVendors[${index}].name`)
    const useCase = coerceText(entry.useCase, '', MAX_TEXT_LENGTH, warnings, `aiVendors[${index}].useCase`)
    if (!name || !useCase) {
      warnings.push(`Skipped AI system row ${index + 1}: name and useCase are required.`)
      return []
    }
    return [
      {
        id: coerceText(entry.id, `ai-import-${index + 1}`, 80, warnings, `aiVendors[${index}].id`),
        name,
        owner: coerceText(entry.owner, 'AI Governance', 80, warnings, `aiVendors[${index}].owner`),
        useCase,
        dataSensitivity: coerceSensitivity(entry.dataSensitivity),
        euExposure: Boolean(entry.euExposure),
        customerImpact: Boolean(entry.customerImpact),
        hasDpa: Boolean(entry.hasDpa),
        humanReview: Boolean(entry.humanReview),
        trainingOptOut: Boolean(entry.trainingOptOut),
        evidenceIds: Array.isArray(entry.evidenceIds)
          ? entry.evidenceIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 12)
          : [],
      },
    ]
  })
}

function dedupeEvidence(evidence: Evidence[], warnings: string[]): Evidence[] {
  const seen = new Set<string>()
  return evidence.filter((entry) => {
    const key = `${entry.title.toLowerCase()}::${entry.body.toLowerCase().slice(0, 200)}`
    if (seen.has(key)) {
      warnings.push(`Dropped duplicate evidence: ${entry.title}`)
      return false
    }
    seen.add(key)
    return true
  })
}

function dedupeVendors(vendors: AiVendor[], warnings: string[]): AiVendor[] {
  const seen = new Set<string>()
  return vendors.filter((entry) => {
    const key = entry.name.toLowerCase()
    if (seen.has(key)) {
      warnings.push(`Dropped duplicate AI system: ${entry.name}`)
      return false
    }
    seen.add(key)
    return true
  })
}

function coerceText(value: unknown, fallback: string, maxLength: number, warnings: string[], label: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  if (trimmed.length <= maxLength) return trimmed
  warnings.push(`${label} was trimmed to ${maxLength} characters.`)
  return trimmed.slice(0, maxLength)
}

function coerceDate(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return new Date().toISOString().slice(0, 10)
}

function coerceTimestamp(value: unknown, now: Date): string {
  if (typeof value === 'string') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  }
  return now.toISOString()
}

function coerceSensitivity(value: unknown): AiVendor['dataSensitivity'] {
  return value === 'low' || value === 'medium' || value === 'high' ? value : 'medium'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

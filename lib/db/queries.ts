import { and, desc, eq } from 'drizzle-orm'
import { assertRole, assertSameOrg, TenantAccessError, type TenantContext } from '../tenancy'
import { getDb, type Database } from './client'
import {
  aiVendors,
  answers,
  auditLog,
  evidence,
  memberships,
  organizations,
  workspaces,
  type AiVendorRow,
  type AnswerRow,
  type EvidenceRow,
  type MemberRole,
  type WorkspaceRow,
} from './schema'

type Db = Database

// Every product query funnels through this so the organization predicate cannot be
// omitted by accident — there is no code path that reads a workspace without it.
function orgScope(context: TenantContext) {
  return eq(workspaces.organizationId, context.organizationId)
}

export async function listWorkspaces(context: TenantContext, db: Db = getDb()): Promise<WorkspaceRow[]> {
  return db.select().from(workspaces).where(orgScope(context)).orderBy(desc(workspaces.updatedAt))
}

export async function getWorkspace(
  context: TenantContext,
  workspaceId: string,
  db: Db = getDb(),
): Promise<WorkspaceRow> {
  const [row] = await db
    .select()
    .from(workspaces)
    .where(and(orgScope(context), eq(workspaces.id, workspaceId)))
    .limit(1)
  assertSameOrg(context, row)
  return row as WorkspaceRow
}

export async function createWorkspace(
  context: TenantContext,
  input: { name: string; questionnaire?: string },
  db: Db = getDb(),
): Promise<WorkspaceRow> {
  assertRole(context, 'member')
  const [row] = await db
    .insert(workspaces)
    .values({
      organizationId: context.organizationId,
      name: input.name,
      questionnaire: input.questionnaire ?? '',
      createdBy: context.userId,
    })
    .returning()
  if (!row) throw new Error('Failed to create workspace')
  await recordAudit(context, { action: 'workspace.create', subjectType: 'workspace', subjectId: row.id }, db)
  return row
}

export async function updateWorkspace(
  context: TenantContext,
  workspaceId: string,
  patch: { name?: string; questionnaire?: string },
  db: Db = getDb(),
): Promise<WorkspaceRow> {
  assertRole(context, 'member')
  await getWorkspace(context, workspaceId, db)
  const [row] = await db
    .update(workspaces)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(orgScope(context), eq(workspaces.id, workspaceId)))
    .returning()
  if (!row) throw new TenantAccessError('Not found in this organization.', 404)
  return row
}

export async function deleteWorkspace(context: TenantContext, workspaceId: string, db: Db = getDb()): Promise<void> {
  assertRole(context, 'admin')
  await getWorkspace(context, workspaceId, db)
  await db.delete(workspaces).where(and(orgScope(context), eq(workspaces.id, workspaceId)))
  await recordAudit(context, { action: 'workspace.delete', subjectType: 'workspace', subjectId: workspaceId }, db)
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

export async function listEvidence(
  context: TenantContext,
  workspaceId: string,
  db: Db = getDb(),
): Promise<EvidenceRow[]> {
  await getWorkspace(context, workspaceId, db)
  return db
    .select()
    .from(evidence)
    .where(and(eq(evidence.organizationId, context.organizationId), eq(evidence.workspaceId, workspaceId)))
    .orderBy(desc(evidence.createdAt))
}

export async function addEvidence(
  context: TenantContext,
  workspaceId: string,
  input: Omit<EvidenceRow, 'id' | 'organizationId' | 'workspaceId' | 'createdAt'>,
  db: Db = getDb(),
): Promise<EvidenceRow> {
  assertRole(context, 'member')
  await getWorkspace(context, workspaceId, db)
  const [row] = await db
    .insert(evidence)
    .values({ ...input, organizationId: context.organizationId, workspaceId })
    .returning()
  if (!row) throw new Error('Failed to add evidence')
  await recordAudit(context, { action: 'evidence.create', subjectType: 'evidence', subjectId: row.id }, db)
  return row
}

export async function deleteEvidence(context: TenantContext, evidenceId: string, db: Db = getDb()): Promise<void> {
  assertRole(context, 'member')
  const [row] = await db
    .select()
    .from(evidence)
    .where(and(eq(evidence.organizationId, context.organizationId), eq(evidence.id, evidenceId)))
    .limit(1)
  assertSameOrg(context, row)
  await db
    .delete(evidence)
    .where(and(eq(evidence.organizationId, context.organizationId), eq(evidence.id, evidenceId)))
  await recordAudit(context, { action: 'evidence.delete', subjectType: 'evidence', subjectId: evidenceId }, db)
}

// ---------------------------------------------------------------------------
// AI vendor register
// ---------------------------------------------------------------------------

export async function listVendors(
  context: TenantContext,
  workspaceId: string,
  db: Db = getDb(),
): Promise<AiVendorRow[]> {
  await getWorkspace(context, workspaceId, db)
  return db
    .select()
    .from(aiVendors)
    .where(and(eq(aiVendors.organizationId, context.organizationId), eq(aiVendors.workspaceId, workspaceId)))
    .orderBy(desc(aiVendors.createdAt))
}

export async function addVendor(
  context: TenantContext,
  workspaceId: string,
  input: Omit<AiVendorRow, 'id' | 'organizationId' | 'workspaceId' | 'createdAt'>,
  db: Db = getDb(),
): Promise<AiVendorRow> {
  assertRole(context, 'member')
  await getWorkspace(context, workspaceId, db)
  const [row] = await db
    .insert(aiVendors)
    .values({ ...input, organizationId: context.organizationId, workspaceId })
    .returning()
  if (!row) throw new Error('Failed to add AI system')
  await recordAudit(context, { action: 'vendor.create', subjectType: 'ai_vendor', subjectId: row.id }, db)
  return row
}

export async function deleteVendor(context: TenantContext, vendorId: string, db: Db = getDb()): Promise<void> {
  assertRole(context, 'member')
  const [row] = await db
    .select()
    .from(aiVendors)
    .where(and(eq(aiVendors.organizationId, context.organizationId), eq(aiVendors.id, vendorId)))
    .limit(1)
  assertSameOrg(context, row)
  await db.delete(aiVendors).where(and(eq(aiVendors.organizationId, context.organizationId), eq(aiVendors.id, vendorId)))
  await recordAudit(context, { action: 'vendor.delete', subjectType: 'ai_vendor', subjectId: vendorId }, db)
}

// ---------------------------------------------------------------------------
// Answers and reviewer sign-off
// ---------------------------------------------------------------------------

export async function listAnswers(
  context: TenantContext,
  workspaceId: string,
  db: Db = getDb(),
): Promise<AnswerRow[]> {
  await getWorkspace(context, workspaceId, db)
  return db
    .select()
    .from(answers)
    .where(and(eq(answers.organizationId, context.organizationId), eq(answers.workspaceId, workspaceId)))
    .orderBy(desc(answers.createdAt))
}

export async function replaceAnswers(
  context: TenantContext,
  workspaceId: string,
  rows: Omit<AnswerRow, 'id' | 'organizationId' | 'workspaceId' | 'createdAt' | 'approvedBy' | 'approvedAt'>[],
  db: Db = getDb(),
): Promise<AnswerRow[]> {
  assertRole(context, 'member')
  await getWorkspace(context, workspaceId, db)
  await db
    .delete(answers)
    .where(and(eq(answers.organizationId, context.organizationId), eq(answers.workspaceId, workspaceId)))
  if (rows.length === 0) return []
  return db
    .insert(answers)
    .values(rows.map((row) => ({ ...row, organizationId: context.organizationId, workspaceId })))
    .returning()
}

/**
 * The reviewer gate. An answer is only sendable once a human with at least member role
 * approves it, and the approval is attributed and audited.
 */
export async function setAnswerApproval(
  context: TenantContext,
  answerId: string,
  approval: 'approved' | 'rejected' | 'draft',
  db: Db = getDb(),
): Promise<AnswerRow> {
  assertRole(context, 'member')
  const [existing] = await db
    .select()
    .from(answers)
    .where(and(eq(answers.organizationId, context.organizationId), eq(answers.id, answerId)))
    .limit(1)
  assertSameOrg(context, existing)

  const [row] = await db
    .update(answers)
    .set({
      approval,
      approvedBy: approval === 'draft' ? null : context.userId,
      approvedAt: approval === 'draft' ? null : new Date(),
    })
    .where(and(eq(answers.organizationId, context.organizationId), eq(answers.id, answerId)))
    .returning()
  if (!row) throw new TenantAccessError('Not found in this organization.', 404)
  await recordAudit(
    context,
    { action: `answer.${approval}`, subjectType: 'answer', subjectId: answerId, metadata: { question: row.question } },
    db,
  )
  return row
}

// ---------------------------------------------------------------------------
// Membership and audit
// ---------------------------------------------------------------------------

export async function findMembership(
  userId: string,
  organizationId: string,
  db: Db = getDb(),
): Promise<{ role: MemberRole } | undefined> {
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)))
    .limit(1)
  return row
}

export async function listMembershipsForUser(userId: string, db: Db = getDb()) {
  return db
    .select({
      organizationId: memberships.organizationId,
      role: memberships.role,
      organizationName: organizations.name,
      slug: organizations.slug,
      plan: organizations.plan,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
}

export async function recordAudit(
  context: TenantContext,
  entry: { action: string; subjectType: string; subjectId?: string; metadata?: Record<string, unknown> },
  db: Db = getDb(),
): Promise<void> {
  await db.insert(auditLog).values({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: entry.action,
    subjectType: entry.subjectType,
    subjectId: entry.subjectId ?? null,
    metadata: entry.metadata ?? {},
  })
}

export async function listAudit(context: TenantContext, limit = 100, db: Db = getDb()) {
  assertRole(context, 'admin')
  return db
    .select()
    .from(auditLog)
    .where(eq(auditLog.organizationId, context.organizationId))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
}

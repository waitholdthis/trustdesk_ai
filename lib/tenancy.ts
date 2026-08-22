import type { MemberRole } from './db/schema'

/**
 * Proof that a specific user may act inside a specific organization. Every product query
 * takes one of these, so tenant scoping is a required argument rather than a convention
 * someone has to remember to apply.
 *
 * The only way to obtain one is `requireTenant()` in lib/session.ts, which reads the
 * signed session and re-checks membership against the database on every request.
 */
export type TenantContext = {
  readonly organizationId: string
  readonly userId: string
  readonly role: MemberRole
}

const rank: Record<MemberRole, number> = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3,
}

export class TenantAccessError extends Error {
  readonly status: number

  constructor(message: string, status = 403) {
    super(message)
    this.name = 'TenantAccessError'
    this.status = status
  }
}

export function hasRole(context: TenantContext, minimum: MemberRole): boolean {
  return rank[context.role] >= rank[minimum]
}

export function assertRole(context: TenantContext, minimum: MemberRole): void {
  if (!hasRole(context, minimum)) {
    throw new TenantAccessError(`This action requires the ${minimum} role or higher.`)
  }
}

/**
 * Guards a row loaded by primary key. Scoping is always applied in SQL first; this is the
 * belt-and-braces check for anything that slips past a WHERE clause.
 */
export function assertSameOrg(context: TenantContext, row: { organizationId: string } | undefined | null): void {
  if (!row || row.organizationId !== context.organizationId) {
    throw new TenantAccessError('Not found in this organization.', 404)
  }
}

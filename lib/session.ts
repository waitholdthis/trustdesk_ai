import { and, eq } from 'drizzle-orm'
import { auth } from './auth'
import { getDb } from './db/client'
import { memberships, organizations } from './db/schema'
import { TenantAccessError, type TenantContext } from './tenancy'

/**
 * The only place a TenantContext is minted. Membership is re-read from the database on
 * every request rather than trusted from the session cookie, so revoking a member takes
 * effect immediately instead of when their session happens to expire.
 */
export async function requireTenant(organizationId?: string): Promise<TenantContext> {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) {
    throw new TenantAccessError('Sign in to continue.', 401)
  }

  const db = getDb()

  if (organizationId) {
    const [row] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.organizationId, organizationId)))
      .limit(1)
    if (!row) {
      // 404, not 403: a non-member should not learn whether the organization exists.
      throw new TenantAccessError('Not found in this organization.', 404)
    }
    return { organizationId, userId, role: row.role }
  }

  const [row] = await db
    .select({ organizationId: memberships.organizationId, role: memberships.role })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .limit(1)

  if (!row) {
    throw new TenantAccessError('No organization is associated with this account.', 403)
  }
  return { organizationId: row.organizationId, userId, role: row.role }
}

export async function currentUserId(): Promise<string | undefined> {
  const session = await auth()
  return session?.user?.id
}

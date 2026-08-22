import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { Database } from '@/lib/db/client'
import { memberships, organizations, users } from '@/lib/db/schema'
import type { MemberRole } from '@/lib/db/schema'
import type { TenantContext } from '@/lib/tenancy'

export type TestDb = { db: Database; reset: () => Promise<void>; close: () => Promise<void> }

// Each PGlite is a full WASM Postgres, so one per test exhausts the worker. Suites create
// a single instance and truncate between cases instead.
const TABLES = [
  'audit_log',
  'answers',
  'ai_vendors',
  'evidence',
  'workspaces',
  'subscriptions',
  'memberships',
  'sessions',
  'accounts',
  'verification_tokens',
  'organizations',
  'users',
]

/**
 * A real Postgres running in-process via PGlite, migrated with the same SQL that runs in
 * production. Tenant-isolation tests are only meaningful against actual SQL semantics.
 */
export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite()
  const db = drizzle(client) as unknown as Database
  await migrate(db as never, { migrationsFolder: './drizzle' })
  return {
    db,
    reset: async () => {
      await client.exec(`TRUNCATE TABLE ${TABLES.join(', ')} RESTART IDENTITY CASCADE;`)
    },
    close: () => client.close(),
  }
}

export async function seedOrg(
  db: Database,
  options: { orgName: string; slug: string; email: string; role?: MemberRole },
): Promise<TenantContext & { organizationName: string }> {
  const [org] = await db
    .insert(organizations)
    .values({ name: options.orgName, slug: options.slug })
    .returning()
  const [user] = await db.insert(users).values({ email: options.email, name: options.email }).returning()
  if (!org || !user) throw new Error('seed failed')

  await db.insert(memberships).values({
    organizationId: org.id,
    userId: user.id,
    role: options.role ?? 'owner',
  })

  return { organizationId: org.id, userId: user.id, role: options.role ?? 'owner', organizationName: org.name }
}

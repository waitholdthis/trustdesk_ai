/**
 * Creates a first organization, owner, and demo workspace so a fresh database is usable.
 * Idempotent: re-running reuses the existing organization and user.
 *
 *   node --experimental-strip-types scripts/seed.ts you@company.com
 */
import { eq } from 'drizzle-orm'
import { getDb } from '../lib/db/client'
import { seedAiVendors } from '../lib/aiGovernance'
import { aiVendors, evidence, memberships, organizations, users, workspaces } from '../lib/db/schema'
import { sampleQuestionnaire, seedEvidence } from '../lib/trustEngine'

async function main() {
  const email = process.argv[2]
  if (!email) {
    console.error('Usage: node --experimental-strip-types scripts/seed.ts <owner-email>')
    process.exit(1)
  }

  const db = getDb()

  const [existingOrg] = await db.select().from(organizations).where(eq(organizations.slug, 'acme')).limit(1)
  const org =
    existingOrg ??
    (await db.insert(organizations).values({ name: 'Acme Inc', slug: 'acme', plan: 'trial' }).returning())[0]
  if (!org) throw new Error('Could not create organization')

  const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  const user = existingUser ?? (await db.insert(users).values({ email, name: email }).returning())[0]
  if (!user) throw new Error('Could not create user')

  const [existingMembership] = await db
    .select()
    .from(memberships)
    .where(eq(memberships.userId, user.id))
    .limit(1)
  if (!existingMembership) {
    await db.insert(memberships).values({ organizationId: org.id, userId: user.id, role: 'owner' })
  }

  const [workspace] = await db
    .insert(workspaces)
    .values({
      organizationId: org.id,
      name: 'Acme Enterprise Security Review',
      questionnaire: sampleQuestionnaire,
      createdBy: user.id,
    })
    .returning()
  if (!workspace) throw new Error('Could not create workspace')

  await db.insert(evidence).values(
    seedEvidence().map((record) => ({
      organizationId: org.id,
      workspaceId: workspace.id,
      title: record.title,
      source: record.source,
      category: record.category,
      owner: record.owner,
      reviewedAt: record.reviewedAt,
      body: record.body,
    })),
  )

  await db.insert(aiVendors).values(
    seedAiVendors().map((vendor) => ({
      organizationId: org.id,
      workspaceId: workspace.id,
      name: vendor.name,
      owner: vendor.owner,
      useCase: vendor.useCase,
      dataSensitivity: vendor.dataSensitivity,
      euExposure: vendor.euExposure,
      customerImpact: vendor.customerImpact,
      hasDpa: vendor.hasDpa,
      humanReview: vendor.humanReview,
      trainingOptOut: vendor.trainingOptOut,
      evidenceIds: [],
    })),
  )

  console.info(`Seeded organization "${org.name}" with owner ${email}.`)
  console.info(`Workspace: ${workspace.name} (${workspace.id})`)
  console.info('Sign in at /sign-in with that email — the link prints to this console in development.')
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

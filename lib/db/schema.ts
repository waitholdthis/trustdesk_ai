import { relations } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const memberRoleEnum = pgEnum('member_role', ['owner', 'admin', 'member', 'viewer'])
export const planEnum = pgEnum('plan', ['trial', 'pilot', 'growth', 'enterprise'])
export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'trialing',
  'active',
  'past_due',
  'canceled',
  'incomplete',
])
export const answerStatusEnum = pgEnum('answer_status', ['ready', 'review', 'blocked'])
export const approvalStatusEnum = pgEnum('approval_status', ['draft', 'approved', 'rejected'])
export const draftSourceEnum = pgEnum('draft_source', ['deterministic', 'claude'])
export const sensitivityEnum = pgEnum('data_sensitivity', ['low', 'medium', 'high'])

// ---------------------------------------------------------------------------
// Auth.js core tables
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: timestamp('email_verified', { withTimezone: true, mode: 'date' }),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const accounts = pgTable(
  'accounts',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (table) => [primaryKey({ columns: [table.provider, table.providerAccountId] })],
)

export const sessions = pgTable('sessions', {
  sessionToken: text('session_token').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { withTimezone: true, mode: 'date' }).notNull(),
})

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: timestamp('expires', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.identifier, table.token] })],
)

// ---------------------------------------------------------------------------
// Tenancy
// ---------------------------------------------------------------------------

export const organizations = pgTable('organizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  plan: planEnum('plan').notNull().default('trial'),
  stripeCustomerId: text('stripe_customer_id').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: memberRoleEnum('role').notNull().default('member'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('memberships_org_user_idx').on(table.organizationId, table.userId),
    index('memberships_user_idx').on(table.userId),
  ],
)

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id')
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  stripeSubscriptionId: text('stripe_subscription_id').unique(),
  stripePriceId: text('stripe_price_id'),
  status: subscriptionStatusEnum('status').notNull().default('trialing'),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// ---------------------------------------------------------------------------
// Product data. Every row carries organization_id so tenant scoping is a
// column predicate the query layer can enforce, not a join it might forget.
// ---------------------------------------------------------------------------

export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    questionnaire: text('questionnaire').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('workspaces_org_idx').on(table.organizationId, table.updatedAt)],
)

export const evidence = pgTable(
  'evidence',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    source: text('source').notNull(),
    category: text('category').notNull(),
    owner: text('owner').notNull(),
    reviewedAt: text('reviewed_at').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('evidence_workspace_idx').on(table.organizationId, table.workspaceId)],
)

export const aiVendors = pgTable(
  'ai_vendors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    owner: text('owner').notNull(),
    useCase: text('use_case').notNull(),
    dataSensitivity: sensitivityEnum('data_sensitivity').notNull().default('medium'),
    euExposure: boolean('eu_exposure').notNull().default(false),
    customerImpact: boolean('customer_impact').notNull().default(false),
    hasDpa: boolean('has_dpa').notNull().default(false),
    humanReview: boolean('human_review').notNull().default(true),
    trainingOptOut: boolean('training_opt_out').notNull().default(false),
    evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ai_vendors_workspace_idx').on(table.organizationId, table.workspaceId)],
)

/** A drafted answer, plus the reviewer decision that governs whether it may be sent. */
export const answers = pgTable(
  'answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    domain: text('domain').notNull(),
    body: text('body').notNull(),
    coverage: integer('coverage').notNull().default(0),
    status: answerStatusEnum('status').notNull().default('review'),
    approval: approvalStatusEnum('approval').notNull().default('draft'),
    source: draftSourceEnum('source').notNull().default('deterministic'),
    citations: jsonb('citations').$type<AnswerCitation[]>().notNull().default([]),
    unsupported: jsonb('unsupported').$type<string[]>().notNull().default([]),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('answers_workspace_idx').on(table.organizationId, table.workspaceId)],
)

/** Append-only. Enterprise buyers ask for this in the questionnaire we are answering. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('audit_log_org_idx').on(table.organizationId, table.createdAt)],
)

export type AnswerCitation = {
  evidenceId: string | null
  title: string
  source: string
  /** Exact text Claude cited, returned by the citations API — verifiable against the record. */
  quote: string
  startCharIndex?: number
  endCharIndex?: number
}

// ---------------------------------------------------------------------------

export const organizationsRelations = relations(organizations, ({ many, one }) => ({
  memberships: many(memberships),
  workspaces: many(workspaces),
  subscription: one(subscriptions),
}))

export const membershipsRelations = relations(memberships, ({ one }) => ({
  organization: one(organizations, { fields: [memberships.organizationId], references: [organizations.id] }),
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
}))

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  organization: one(organizations, { fields: [workspaces.organizationId], references: [organizations.id] }),
  evidence: many(evidence),
  aiVendors: many(aiVendors),
  answers: many(answers),
}))

export const evidenceRelations = relations(evidence, ({ one }) => ({
  workspace: one(workspaces, { fields: [evidence.workspaceId], references: [workspaces.id] }),
}))

export const aiVendorsRelations = relations(aiVendors, ({ one }) => ({
  workspace: one(workspaces, { fields: [aiVendors.workspaceId], references: [workspaces.id] }),
}))

export const answersRelations = relations(answers, ({ one }) => ({
  workspace: one(workspaces, { fields: [answers.workspaceId], references: [workspaces.id] }),
}))

export type Organization = typeof organizations.$inferSelect
export type Membership = typeof memberships.$inferSelect
export type MemberRole = (typeof memberRoleEnum.enumValues)[number]
export type WorkspaceRow = typeof workspaces.$inferSelect
export type EvidenceRow = typeof evidence.$inferSelect
export type AiVendorRow = typeof aiVendors.$inferSelect
export type AnswerRow = typeof answers.$inferSelect

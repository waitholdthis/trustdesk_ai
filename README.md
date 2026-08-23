# TrustDesk AI

Multi-tenant SaaS for security-questionnaire response automation.

Product promise: help B2B SaaS teams turn approved security, compliance, and AI-governance evidence
into questionnaire answers that cite their source — so enterprise deals stop stalling in security
review, and nothing goes to a buyer that a human has not approved.

## Stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript strict |
| Database | Postgres via Drizzle ORM |
| Auth | Auth.js v5, email magic link, database sessions |
| AI | Claude (`claude-opus-5`) with the citations API |
| Billing | Stripe subscriptions with signed webhooks |
| Tests | Vitest, PGlite (real Postgres in-process) |
| Hosting | Vercel |

## How answers are drafted

Two engines share one contract: an answer must cite approved evidence or declare that it cannot.

**Deterministic engine** (`lib/trustEngine.ts`) — no API key required. Word-boundary domain
classification, evidence ranking, and a drafter that quotes the record it cites. It never
manufactures a "Yes"; term overlap is not entailment.

**Claude engine** (`lib/ai/draft.ts`) — each evidence record is sent as a separate *citable
document* with `citations: {enabled: true}`. Claude returns character-level citations into the
actual evidence text, so every sentence resolves to a specific record and a verbatim quote a
reviewer can check.

The guarantees that matter:

- **Coverage is measured against cited text, not generated text.** An eloquent uncited paragraph
  scores zero. Claiming BYOK support while citing "encrypted at rest with managed keys" does not
  raise the score — the term `byok` is reported as unsupported.
- **An answer that cites nothing is `blocked`,** however confident the prose.
- **Every question term the evidence does not address is listed back to the reviewer.**
- **Nothing is sendable without sign-off.** Approval is a database state transition, attributed to
  a user, timestamped, and written to an append-only audit log.

## Tenancy

Every product row carries `organization_id`, so tenant scoping is a column predicate rather than a
join someone might forget. The only way to obtain a `TenantContext` is `requireTenant()`, which
re-reads membership from the database on every request — revoking a member takes effect
immediately, not when their session expires. Cross-tenant reads return **404, not 403**, so a
non-member cannot confirm a resource exists.

`lib/db/tenancy.test.ts` proves this against real SQL: cross-tenant list, read, update, delete,
evidence attach, register read, audit scope, and approval are each asserted to fail.

## Local setup

```bash
npm install
cp .env.example .env               # set DATABASE_URL; AUTH_SECRET can be any 32-byte secret
npm run db:check                   # verify the connection before migrating
npm run db:migrate                 # apply migrations
npm run db:seed you@company.com    # create an org, owner, and demo workspace
npm run dev
```

Optional keys may be left blank — a blank line is treated as unset.

Sign in at `/sign-in`. Without `RESEND_API_KEY`, the magic link prints to the server console —
same token flow, different delivery channel. There is no development auth bypass.

`ANTHROPIC_API_KEY` and the Stripe keys are optional. Without them the Claude button is disabled
and billing routes return 501; everything else works.

## Commands

```bash
npm run dev          # next dev
npm run build        # next build
npm run test         # vitest
npm run typecheck    # tsc --noEmit
npm run check        # lint + typecheck + test + build
npm run db:generate  # generate a migration from schema.ts
npm run db:migrate   # apply migrations
npm run db:seed      # seed an org + owner + demo workspace
```

## Deployment

Import the repo at vercel.com/new. Set the environment variables from `.env.example`, then point
`STRIPE_WEBHOOK_SECRET` at a webhook delivering to `/api/stripe/webhook`.

`next.config.ts` sets HSTS, `X-Frame-Options: DENY`, `nosniff`, a locked-down `Permissions-Policy`,
and a CSP. The build requires no secrets — environment is validated lazily at request time, so a
misconfigured deployment returns a 503 naming the missing variable instead of a blank 500.

## Verification performed

- `npm run check` passes: oxlint, strict `tsc`, 88 Vitest tests, `next build`.
- **Run end to end against a managed Postgres (Neon, PostgreSQL 18.6):** migrations applied, seed
  executed, magic-link sign-in completed, evidence attached, answers drafted, approval recorded,
  and the audit trail verified in the database.
- Tenancy and route suites run against a real Postgres (PGlite) using the production migrations.
- Production server booted with **no environment configured**: `/` returned 200 with security
  headers; `/api/workspaces` returned 503 naming `DATABASE_URL` and `AUTH_SECRET`.
- `npm audit --omit=dev` reported 0 vulnerabilities in the production dependency tree. Four
  moderate dev-only advisories exist in `drizzle-kit`'s transitive `esbuild` (a dev-server issue
  in a build-time CLI that ships nothing to the runtime bundle); the available fix is a breaking
  downgrade to `drizzle-kit@0.18`, so it is deliberately not applied.

## Known gaps

- **Stripe is code-complete but unexercised.** Checkout and webhook handling are implemented and
  signature rejection is tested, but no live test-mode transaction has been run.
- **Claude drafting is tested against a mocked client.** The request shape, citation parsing,
  coverage scoring, and refusal handling are covered; no live API call has been made.
- **No org invitations UI.** Membership rows must be inserted directly or via the seed script.
- **No file ingestion.** CSV/XLSX/DOCX questionnaire upload is not built.
- Row-level security is not enabled in Postgres; isolation is enforced in the query layer and
  tested, but defense-in-depth RLS policies are not yet written.

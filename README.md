# TrustDesk AI

TrustDesk AI is a high-ticket B2B SaaS MVP for security-questionnaire response automation.

Product promise: help B2B SaaS teams turn approved security, compliance, and AI-governance evidence into buyer-safe questionnaire answers so enterprise deals do not stall in legal/security review.

## Why this wedge

No honest operator can guarantee “millions in 30 days.” The commercial thesis is still strong because this is a budgeted, urgent, high-ACV pain:

- AI governance market projected by MarketsandMarkets to grow from $0.89B in 2024 to $5.78B by 2029: https://www.marketsandmarkets.com/Market-Reports/ai-governance-market-176187291.html
- Vanta sells AI-powered questionnaire automation: https://www.vanta.com/products/questionnaire-automation
- Conveyor positions itself as an AI customer security review platform: https://www.conveyor.com/
- HyperComply positions around automated security questionnaires: https://www.hypercomply.com/
- The EU AI Act creates a rising compliance/governance trigger: https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai
- NIST AI RMF gives US/non-EU buyers a formal governance baseline: https://www.nist.gov/itl/ai-risk-management-framework
- ISO/IEC 42001 is becoming the AI management-system anchor: https://www.iso.org/standard/81230.html
- IBM’s breach report reinforces security-risk budget gravity: https://www.ibm.com/reports/data-breach

## Built MVP

The current local app includes:

- cinematic landing page and high-ticket positioning
- live questionnaire textarea seeded with sample security questions
- deterministic word-boundary domain classifier for access control, encryption, incident response, AI governance, vendor risk, continuity, privacy, and SDLC
- evidence vault seeded with approved control examples
- add-evidence workflow
- evidence-grounded answer drafter that quotes the records it cites and never asserts a control the evidence does not support
- per-answer evidence coverage, status, citations, and an explicit list of question terms the cited evidence does not address
- executive packet builder
- AI vendor governance register seeded with example AI systems
- AI risk scoring for EU exposure, data sensitivity, customer impact, DPA status, human review, training opt-out, and evidence gaps
- governance packet metrics for high/critical systems, EU-exposed systems, and missing controls
- copy-to-clipboard markdown export
- browser-persistent workspace vault with JSON export/import
- clipboard-fallback markdown download when browser permissions block copy access
- import safety rails for malformed, duplicate, oversized, or noisy workspace files
- responsive cockpit UI
- unit tests for domain classification, questionnaire parsing, answer grounding, packet export, AI governance, workspace import/export, and browser fallback behavior

## How answers are drafted

TrustDesk ranks approved evidence against each question, then drafts the answer **from** the evidence
rather than concluding on its own:

- The draft quotes the primary cited record and names its source and review date.
- It never manufactures a "Yes" — term overlap is not proof that a control exists.
- Every question term the cited evidence does not mention is listed back to the reviewer.
- `coverage` is the share of question terms the citations actually address, not a confidence score.
- An answer with no citation at all is `blocked`, and one whose citations all come from another
  control area is flagged as such.

Nothing here replaces human sign-off; the packet says so on its first line.

## Architecture

Current implementation is local-first React/TypeScript:

- `src/App.tsx`: product UI, cockpit state, evidence-entry workflow, export/import actions, clipboard/download fallbacks
- `src/lib/trustEngine.ts`: deterministic parsing, classification, evidence ranking, answer drafting, packet export
- `src/lib/trustEngine.test.ts`: regression coverage for the questionnaire engine
- `src/lib/aiGovernance.ts`: AI vendor register, governance scoring, missing-control detection, executive packet metrics, register markdown export
- `src/lib/aiGovernance.test.ts`: regression coverage for AI vendor governance scoring
- `src/lib/workspace.ts`: local-first workspace serialization, import validation, dedupe, filename safety
- `src/lib/workspace.test.ts`: regression coverage for portable workspace import/export
- `src/App.test.tsx`: browser interaction coverage for persistence, export fallback, evidence, AI-register flows, and storage-failure recovery
- `src/test/setup.ts`: Vitest jsdom setup and jest-dom matchers
- `src/App.css` + `src/index.css`: cinematic responsive interface

Production architecture path:

1. Frontend: React/Next.js or Vite + hosted static shell.
2. Backend API: Node/Fastify or Next API routes.
3. Database: Postgres with row-level tenant isolation.
4. Object store: encrypted evidence files and questionnaire imports.
5. AI layer: retrieval-augmented answer drafting with strict citation requirements and human approval gates.
6. Integrations: Google Drive, Notion/Confluence, Slack, Salesforce/HubSpot, Vanta/Drata/Secureframe evidence exports.
7. Billing: Stripe paid pilots, annual subscriptions, implementation services.
8. Security: SSO/SAML, audit log, signed packet exports, data retention controls.

## Deployment

The app is a static, client-only bundle: no backend, no network calls, no environment variables.
It is configured for Vercel in `vercel.json`.

**Recommended — connect the repo:** import the repository at vercel.com/new. Vercel detects Vite,
runs `npm ci && npm run build`, and publishes `dist/`. Every push then deploys, and
`.github/workflows/ci.yml` gates it on lint, tests, and a strict TypeScript build.

**Or deploy from the CLI:**

```bash
npm i -g vercel
vercel        # preview deploy
vercel --prod # production deploy
```

`vercel.json` sets a strict Content-Security-Policy (`default-src 'self'`, no `unsafe-inline`,
no `unsafe-eval`), HSTS, `X-Frame-Options: DENY`, `nosniff`, a locked-down `Permissions-Policy`,
cross-origin isolation headers, immutable caching for hashed assets, and revalidation for
`index.html`. The build emits no inline scripts or styles and calls no external origin, so the
policy needs no exceptions.

After the first deploy:

1. Confirm the download and import buttons work in a real browser (CSP is only enforced there).
2. Add `og:url` and an `og:image` to `index.html` now that the domain exists — link previews
   currently render without an image.

## 30-day commercial plan

1. Days 1-3: ship demo, landing page, packet export, and concierge workflow.
2. Days 4-10: outbound to 500 funded B2B SaaS companies with a direct offer: “send the questionnaire blocking your deal; we return a reviewed response packet in 24 hours.”
3. Days 11-17: close paid pilots at $2k-$5k, manually assist evidence ingestion, capture repeatable templates.
4. Days 18-24: convert pilots into $18k-$60k annual contracts with implementation.
5. Days 25-30: partner with fractional CISOs, SOC 2 auditors, and sales-engineering consultants to multiply distribution.

## Commands

```bash
npm install
npm run dev
npm run test
npm run build
npm run check
```

## Verification performed

- `npm run check` passed: oxlint, 68 Vitest tests, strict TypeScript build, Vite production build.
- `npm audit --audit-level=moderate --json` reported 0 vulnerabilities.
- HTTP smoke test against `http://127.0.0.1:4190/` confirmed HTTP 200, expected title, root div, and Vite asset module.
- Production `dist/` served locally with `vercel.json` headers applied: every security header present, hashed assets returned `immutable` caching, `index.html` returned `must-revalidate`, favicon and `robots.txt` resolved, and unknown paths returned 404.
- `.github/workflows/ci.yml` runs `npm run check` plus `npm audit` on every push and pull request.

## Next production sprint

- Add backend tenancy and auth.
- Add file upload/parsing for CSV/XLSX/DOCX questionnaires and policies.
- Add vector retrieval with citation-grounded AI generation.
- Add reviewer approval workflow.
- Add Stripe billing and pilot checkout.
- Deploy landing/demo to Vercel or Cloudflare Pages.

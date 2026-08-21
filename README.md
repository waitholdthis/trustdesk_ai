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
- deterministic domain classifier for access control, encryption, incident response, AI governance, vendor risk, continuity, privacy, and SDLC
- evidence vault seeded with approved control examples
- add-evidence workflow
- answer generator with confidence, status, citations, and missing-proof warnings
- executive packet builder
- AI vendor governance register seeded with example AI systems
- AI risk scoring for EU exposure, data sensitivity, customer impact, DPA status, human review, training opt-out, and evidence gaps
- governance packet metrics for high/critical systems, EU-exposed systems, and missing controls
- copy-to-clipboard markdown export
- browser-persistent workspace vault with JSON export/import
- clipboard-fallback markdown download when browser permissions block copy access
- import safety rails for malformed, duplicate, oversized, or noisy workspace files
- responsive cockpit UI
- unit tests for domain classification, answer generation, packet export, AI governance, workspace import/export, and browser fallback behavior

## Architecture

Current implementation is local-first React/TypeScript:

- `src/App.tsx`: product UI, cockpit state, evidence-entry workflow, export/import actions, clipboard/download fallbacks
- `src/lib/trustEngine.ts`: deterministic parsing, classification, evidence ranking, answer drafting, packet export
- `src/lib/trustEngine.test.ts`: regression coverage for the questionnaire engine
- `src/lib/aiGovernance.ts`: AI vendor register, governance scoring, missing-control detection, executive packet metrics
- `src/lib/aiGovernance.test.ts`: regression coverage for AI vendor governance scoring
- `src/lib/workspace.ts`: local-first workspace serialization, import validation, dedupe, filename safety
- `src/lib/workspace.test.ts`: regression coverage for portable workspace import/export
- `src/App.test.tsx`: browser interaction coverage for persistence, export fallback, evidence, and AI-register flows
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

- `npm run check` passed: oxlint, 13 Vitest tests, TypeScript build, Vite production build.
- `npm audit --audit-level=moderate --json` reported 0 vulnerabilities.
- HTTP smoke test against `http://127.0.0.1:4190/` confirmed HTTP 200, expected title, root div, and Vite asset module.

## Next production sprint

- Add backend tenancy and auth.
- Add file upload/parsing for CSV/XLSX/DOCX questionnaires and policies.
- Add vector retrieval with citation-grounded AI generation.
- Add reviewer approval workflow.
- Add Stripe billing and pilot checkout.
- Deploy landing/demo to Vercel or Cloudflare Pages.

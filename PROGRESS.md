# Verified checkpoint · 2026-12-20

## Current phase and task

User phases 1–3 and the master foundation gate remain open. Working parts of phases 4–7 exercise the foundation end to end. Last task was verification of independent tenant branding approval and the direct patient-to-provider workflow. Next task is identity and membership hardening. Read the V2 master before resuming. No enterprise module is certified complete under the full quality gates.

## Implemented and verified locally

- pnpm and Turbo monorepo. Strict TypeScript, two Next apps, Nest API, Prisma/PostgreSQL, local worker, shared config policy, generated OpenAPI types and design tokens.
- Three migrations and rerunnable synthetic seed. Six cities, four independent organizations, five branches and twenty sample offerings. Manual origin and destination, route and service eligibility. Bangkok remains discovery only.
- Anonymous search, like-service comparison, single-currency budget, consented patient request, provider review, patient withdrawal and staff access removal. Local session revocation, scoped case queries, PostgreSQL RLS, idempotency and version checks. The confirmation state acknowledges a request only.
- Tenant brand preview, version history, independent review and publication, restore as new draft. Case access denied to the Delhi reviewer. Other settings are not exposed by this workflow.
- Local simulated outbox receipts, duplicate handling, audit rows, CI definition and isolated physical-copy recovery check.

## Files changed

- Root workspace, lockfile, Turbo, ESLint, Playwright and example environment. All requested project memory documents are present. The master file is preserved.
- apps/api contains Prisma schema, migrations, synthetic seed, Nest controllers, OpenAPI and database integration tests. apps/worker contains local delivery and replay tests.
- apps/marketplace-web and apps/erp-web contain public, patient, staff and brand settings flows. packages contains api-client, config and design-tokens.
- scripts contains PostgreSQL lifecycle and restore drill. infra contains alternate Compose setup. e2e contains browser flows and axe checks. .github/workflows/ci.yml defines local-only regression. docs/screenshots records desktop, mobile viewport and staff views.
- No commit was created. Runtime secrets, database files and local logs are ignored.

## Evidence

On macOS arm64, Node 26.12.0, pnpm 10.20.0 and PostgreSQL 17.12. Used npx to invoke pnpm.

| Command | Actual result |
|---|---|
| pnpm install --frozen-lockfile | Passed |
| pnpm db:setup and pnpm contract | Repeated successfully, three migrations current and OpenAPI regenerated |
| pnpm check | ESLint passed, all seven workspace typechecks and six build tasks successful with Turbo caching |
| pnpm test within check | 9 API, 2 configuration and 1 worker test passed |
| pnpm e2e within check | 8 Chrome tests passed, zero skipped, including two automated landing page accessibility checks |
| pnpm audit and pnpm audit --prod | Zero known advisories after updates, initial production scan had 26 |
| Offline restore drill | Copy checksum matched. Isolated cluster on port 55433 showed 3 migrations, 4 organizations, 20 offers and 12 cases at drill time. Empty-scope access denied on 3 protected tables. Original cluster restarted |
| pnpm dev | Local API health, both web roots and proxied catalog returned HTTP 200. Staff sign-in and rendered queue verified |

The development processes were started on loopback. Check ports before restarting. Stop the development servers before production builds or browser regression. Use README.md for bootstrap. The first comparison test used an ambiguous selector. Axe caught low contrast and a mismatched brand label. Both were corrected and regression passed. The medical travel filter now includes domestic intercity care.

## Decisions, known issues and blockers

Embedded PostgreSQL substitutes for missing Docker on this host. Docker Compose and hosted CI have not run. Use the local polling worker until Redis/BullMQ is integrated. Browser mobile widths are separate from native app testing. The local database owner is a non-superuser with forced RLS on cases, configuration and receipts. Separate service roles and remaining data-store isolation are pending. Demo identity is a shared account selector with no proof of identity. Do not expose these apps to a network or use real data. See DECISIONS.md, SECURITY.md and THREAT_MODEL.md.

No external services or production deployment are enabled. There is no blocker to further local development. Production requires independent clinical, legal, security and operational review. External services need explicit approval and credentials.

## Pending work

1. Replace demo sign-in with real identity, privileged MFA, invitations and revocable multi-membership switching. Implement scoped custom role grants, separate runtime and migration privileges, and extend isolation tests.
2. Extend admin scope inheritance, effective dates, audit diffs, dynamic forms and market management. Add verified catalog publication, nearby search, localization and payer validity checks.
3. Complete appointments, immutable priced quote revisions, secure documents and recipient grants before booking. Continue remaining ERP, CRM, travel, commerce, native apps, analytics, AI, integration and hardening gates in DEVELOPMENT_ROADMAP.md. See TASKS.md and TESTING.md.

## Identity increment in progress

Resumed the interrupted identity change after checking the saved files and migration state. Migration four was already applied. Added mc_api and mc_worker grants, an isolated worker environment, staff fixture CLI and browser test support. Two runtime database policy tests and two worker tests passed against PostgreSQL. Staff login and multi-membership integration are pending full verification. The earlier checkpoint remains the historical baseline.

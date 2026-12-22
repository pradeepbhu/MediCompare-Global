# System boundaries

```mermaid
flowchart LR
  Public[Marketplace and patient web] -->|same origin v1| API[NestJS]
  Staff[Hospital ERP] -->|same origin v1| API
  API --> Auth[Session and membership]
  API --> Catalog[Public catalog and routes]
  API --> Cases[Case transitions and consent]
  Auth --> PG[(PostgreSQL)]
  Catalog --> PG
  Cases -->|case + audit + outbox in one transaction| PG
  Worker[Local delivery worker] -->|lock batch and write receipts| PG
```

Next.js applications proxy to the loopback API. The catalog is public synthetic data. The API derives patient or tenant context from the session, resolves eligibility from stored offers and routes, and applies the same scope in Prisma predicates and transaction-local PostgreSQL settings. Composite keys guard offer ownership. The migration and fixture role mc_app owns the schema objects. Separate logins mc_api and mc_worker have explicit runtime grants defined in infra/runtime-grants.sql. Application roles cannot create schema objects. Tenant context is transaction-local. The API still has trusted access to the identity registry.

Case state is distinct from clinical approval, quoted terms, slot reservations and payments. Outbox delivery uses a tenant predicate, locked batches, unique event receipts and transactional acknowledgement. A failed transaction rolls back the entire batch. The poller simulates delivery only. Outbox insertion checks the matching visible case, version and status. Worker reads use tenant RLS and omit case identifiers. The worker can acknowledge consumption but cannot change the payload. Redacted operational telemetry, retry budgets and dead letters remain open.

The configuration library accepts only brand, theme and comparison limit. Drafts replace one scope's overrides. Separate review precedes publication. Restoring an old revision creates a new draft. Effective settings overlay platform, country, tenant, branch and user in that order. Tenant brand names are persisted with forced row security and server-checked membership grants. The staff console previews, drafts and publishes through separate accounts. Other settings and levels remain library-only.

OpenAPI describes the HTTP boundary. A generated typed client is available separately. Web apps use local fetch adapters. The marketplace imports generated catalog, session and case response types. Keep the modular monolith until observed scaling or ownership constraints justify extraction. Redis-backed BullMQ dispatches tenant work when configured. PostgreSQL retains the durable outbox. Private MinIO is limited to synthetic service probes. Two Expo clients use the loopback v1 API.

## Access and identity · 2026-12-21

The API derives review scope from authenticated membership. PostgreSQL verifies the administrator session again, locks the coordinator credential before the grant, then updates the grant, sessions and audit in one transaction. Patient credentials use a separate registry and the existing bearer session model.


## Local identity and directory checkpoint · 2026-12-21

Enrollment and identity linking run inside the API. The demo uses a local code sink and ephemeral signing keys. PostgreSQL transactions protect account creation, authenticator rotation, session invalidation and role acceptance. Public provider profiles use only the public catalog. Patient mobile keeps individual sessions in memory.


## Invited staff enrollment · 2026-12-21

The staff pairing controller reuses the local OTP inbox and credential encryption. Challenge lookup and pairing are short-lived process state. The database gates final invitation acceptance and recovery. Local staff lifecycle instructions are in SETUP.md.


## Branch role permissions and retirement · 2026-12-21

The case API resolves permissions at request time. Existing branch roles stay immutable, except for one-way retirement. The role catalog filters retired roles while authorization and access history continue to resolve the original grant. The ERP blocks stale role selections until the administrator chooses access again.

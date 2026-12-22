# Threat model

## Scope and data flow

This model covers the local healthcare discovery and request vertical slice, including anonymous catalog discovery, demo session issuance, consented sharing with a selected provider, staff transitions, patient withdrawal, versioned tenant branding configuration, audit events and local outbox processing. Real patient information, clinical documents, clinical decisions, third-party messages and live payment processing remain outside the current implementation.

```mermaid
flowchart LR
    Visitor[Anonymous visitor / patient]
    Staff[Provider staff]
    subgraph LocalBrowser[Browser trust boundary]
      Public[Marketplace web]
      ERP[Staff web]
    end
    subgraph LocalServer[Application trust boundary]
      API[Nest REST API]
      Auth[Session and membership lookup]
      Rules[Case permissions and transition rules]
      Worker[Local outbox worker]
    end
    subgraph Storage[Database trust boundary]
      DB[(PostgreSQL)]
    end
    Visitor --> Public
    Staff --> ERP
    Public -->|Proxy + bearer token| API
    ERP -->|Proxy + bearer token| API
    API --> Auth
    API --> Rules
  API -->|Configuration permissions| Config[Brand revision service]
  Config -->|Separate configuration scope| DB
    Auth --> DB
    Rules -->|Transaction-local scope| DB
    Worker -->|Tenant-scoped receipt processing| DB
```

The browser, submitted IDs and request bodies are untrusted. The API derives identity and tenant from an authenticated, active session. PostgreSQL is a second enforcement layer for care request rows. The worker shares the local database and must maintain the tenant context for receipts. Deployment, operating-system accounts and database migration privileges form separate administrative trust boundaries.

## Assets and security objectives

- Identity and membership records, session bearer tokens and database credentials must remain confidential.
- A patient's consented request is sensitive even when it contains only city, requested service and timestamps. Its intended recipient, ownership, consent version, and revocation state require integrity and privacy.
- Public catalog offers and eligibility routes require provenance and integrity.
- Status versions, audit events and local worker receipts record important changes and must remain consistent.
- Availability of catalog and request services matters to ongoing care coordination.

## Threats and mitigations

Priority reflects the expected effect in a future system handling real data.

| Threat | Priority | Current controls | Remaining work and verification |
| --- | --- | --- | --- |
| Staff attempts to enumerate or modify another tenant's case | Critical | Membership-derived scope, permission atoms, scoped queries, UUIDs, composite FK constraints and forced case RLS | Cross-tenant API mutation/read tests, direct database scope tests and regression coverage on every new resource |
| Patient reads another patient's request, or staff impersonates a patient | Critical | Patient ownership constraints, server-side role permission map, session membership consistency | Add multiple-patient fixtures, revocation and privilege-escalation tests |
| Configuration tampering or a branding reviewer accesses care records | High | Separate configuration RLS scope, membership-derived draft/review/read grants, latest-version transitions, independent author and reviewer, serialized writes and audit; reviewers denied care requests | Test cross-tenant history, independent approval, unpublished and stale versions, reviewed restore, configuration context cleanup and reviewer case denial; extend controls to future settings |
| Shared synthetic credentials or replayed staff code | Critical | Staff demo endpoint denied, password verification, one-use TOTP step, login throttling and atomic session rotation | Separate device enrollment, patient identity and managed key custody |
| Database owner or worker defeats tenant policy | Critical | Separate runtime logins, column grants, RLS for cases, config, outbox and receipts | Protect owner credentials, isolate deployment roles and continuously check grant drift |
| Access persists after a patient withdraws sharing permission | High | Revocation timestamp and status consistency constraint, provider queries exclude revoked rows, RLS rejects revoked tenant access | Test withdrawal vs concurrent updates and stale UI, add cache invalidation and retention workflows |
| Stolen bearer token or browser script execution | High | Random opaque token, digest storage, bounded expiry and server revocation, memory-only browser sessions | TLS, CSP, XSS and supply-chain review, privileged session reauthentication, production secure cookie and CSRF design |
| Mass assignment or malicious input | High | Validation whitelist, forbidden unexpected fields, typed enums, UUID validation, Prisma queries and parameterized raw SQL | Test malformed and oversized payloads, injection and query-complexity limits |
| Duplicate or concurrent status/lifecycle mutation | High | Idempotency key with patient scope, row lock during case creation, immutable version comparison, transition validation and transactional event recording | Race and replay tests, recovery verification and immutable quote acceptance in later phases |
| Unauthorized service route or fabricated availability | High | Eligible offer and explicit enabled origin/destination/service route required to create a request | Add controlled market policy publication, evidence-backed verification and independent legal/clinical sign-off |
| Leakage in responses, logs, error messages or analytics | High | Generic internal errors with request IDs, no response caching, minimal case projection, staff metrics scoped to shared rows | Privacy review of logging, observability, export controls and small-cohort metrics; maintain PHI-free notifications |
| Audit deletion, alteration or misleading attribution | High | Actor, tenant, case and action captured for case mutations within transaction; session and queue access events | Append-only audit permissions, integrity verification, retention and monitoring |
| Worker duplicates processing or crosses tenant boundaries | High | Tenant filter, transaction-local receipt scope, SKIP LOCKED, unique event receipt and atomic mark consumed | Separate worker privileges, retries/dead-letter handling and scaling tests before external delivery |
| Denial of service or request amplification | Medium | Basic application request limit, paged case list | Per-route, per-client and per-identity throttling; resource limits, backpressure and measured load tests |
| Supply-chain or local credential compromise | High | Pinned workspace lockfile, generated local credentials kept outside source | Continuous dependency and secret scans, restricted runtime roles, patch management and review of transitive dependencies |
| Sensitive documents, payment webhooks, exports or AI processing | Critical when enabled | No such endpoints or external integrations in this slice | Separate threat modeling, lawful access, signatures and replay protection, file quarantine and scanning, encryption, audit and human review before enablement |

## Security acceptance gates

1. Execute the tenant, identity, ownership, withdrawal, route eligibility, version, independent configuration approval, replay and RLS tests against local PostgreSQL. Record actual outcomes in PROGRESS.md and the test matrix.
2. Verify that tests exercise ordinary application entry points and direct data isolation, including consecutive requests using different tenant contexts on pooled connections.
3. Verify that every future protected endpoint has explicit permission, scope and consent enforcement before adding it to the UI.
4. For production, validate identity, authorization, privacy, network, database, storage, dependency and incident-response controls through independent security assessment. Confirm lawful service and geographic scope, and obtain required clinical, legal and operational approvals.

## Local onboarding checkpoint · 2026-12-20

Duplicate issue attempts serialize per organization and recipient. Forced row security scopes lists. Acceptance checks the issuer and expiry in PostgreSQL. Pending cancellation cannot withdraw an accepted grant. A guarded decision function verifies the live administrator, serializes target login and switching, rejects stale reviews and revokes only matching sessions. Redis dispatch contains tenant references. Local object storage is excluded from patient workflows.

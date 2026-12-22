# Delivery dependencies

```mermaid
graph TD
  Workspace --> Database
  Workspace --> Tokens
  Database --> Identity --> Membership --> Authorization
  Authorization --> Configuration --> Markets
  Database --> Catalog
  Markets --> Discovery
  Catalog --> Discovery
  Tokens --> Discovery
  Discovery --> Compare --> Budget
  Discovery --> Consent
  Authorization --> Consent
  Consent --> Cases --> StaffQueue
  Cases --> Outbox --> Delivery
  Cases --> Documents --> ClinicalReview --> QuoteVersions
  QuoteVersions --> Booking --> Ledger --> Reconciliation
  Booking --> OptionalTravel
  Membership --> Plans --> Billing --> Ledger
  StaffQueue --> CRM --> Support
  Cases --> Metrics --> ScopedAnalytics
  Authorization --> OpenAPI --> Mobile
  Configuration --> OptionalAdapters
```

Configuration, contracts and authorization mature alongside the consuming features. The first slice uses seeded route settings. No travel or intermediary dependency may gate domestic care. AI, messaging, geocoding and payment providers are optional and disabled by default.

## Local onboarding checkpoint · 2026-12-20

ERP invitation panel → authenticated v1 API → transaction-scoped invitation policy → membership activation trigger → refreshed staff session. Native discovery and partner queue → generated contract types and shared design tokens → API. Local outbox → optional BullMQ dispatch → scoped PostgreSQL receipts.

## Access and identity · 2026-12-21

Access reviews → live administrator session → invitation provenance → coordinator credential lock → membership, scoped session invalidation and audit. My care → patient credentials → patient-scoped cases.

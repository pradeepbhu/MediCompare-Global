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

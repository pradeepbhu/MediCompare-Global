# Data dictionary for the synthetic pilot

All data is fictional. Identifiers are UUIDs unless a composite or digest key is specified below. API timestamps use ISO 8601 UTC. See the [database diagram](DATABASE_ERD.md) for relationships.

| Table | Key and meaning | Visibility and constraints |
| --- | --- | --- |
| User | `id`, unique demo `account`, display `name`, role `PATIENT` or `STAFF` | Profile shown to session owner |
| StaffCredential | One row per provisioned staff user, keyed by `userId`. Random salt, scrypt password hash, AES-256-GCM sealed TOTP secret and `lastStep` initialized to −1 | Internal. API can update only the monotonic accepted time step. Local seed stores synthetic factors in ignored owner-only `.local/staff.json` and encryption key in `.local/staff.key` |
| Session | SHA-256 `digest` of a random 32-byte bearer token, user and optional membership, expiry and revocation time | Internal. No plaintext bearer token stored in PostgreSQL |
| Organization | `id` and unique display name | Security boundary used as `tenantId` |
| Membership | `id`, unique user and tenant pair, `active`, `configAccess` of read, draft or review | Only the signed-in user sees their active membership IDs, organization names and access levels. Deactivation blocks use of the associated session |
| GeoLocation | `id`, unique country code, region and city tuple, country name | Public directory of cities. No patient coordinates |
| MarketRoute | Origin city, destination city and service type form the key, with enabled flag, version and update time | Disabled by default. Public catalog exposes eligible origin IDs |
| Branch | `id`, tenant, unique provider label, location and languages | Public provider information without tenant identifier |
| Offer | `id`, unique branch, service and version tuple, specialty, type, currency, minor-unit price, inclusions, exclusions, eligibility | Public synthetic estimate. Null means unknown. A database check rejects negative values |
| CareCase | `id`, patient, recipient tenant, offer, origin, journey, status, version, consent version and timestamps, patient-scoped idempotency key | Private and row protected. Staff access ends at withdrawal |
| ConfigRevision | Keyed by tenant and version, with brand, state, author, reviewer, publisher, effective time and optional source version | Row protected. Publication requires independent approval. Restoring an earlier version creates a draft |
| AuditEvent | `id`, actor, optional tenant, case and configuration version, action and creation time | Internal. Records sign-in, organization switch, sign-out, case list reads and successful case or brand changes |
| OutboxEvent | `id`, tenant, unique case and version pair, status, creation and consumption times | Internal polling queue scoped by tenant for worker reads and updates. A null consumption timestamp means pending delivery |
| EventReceipt | `eventId` primary key, tenant, status and creation time | Tenant-protected local delivery receipt. Worker replay uses the same event key |

## Interpretation

`OPD` means an outpatient visit request. `SURGERY` means a direct request for an estimate. Each offer has a single fixture currency. INR, AED and THB samples use 100 minor units per major unit. No exchange rate, insurer approval or verified price is assumed.

Journey compares the origin to the branch city. A different country yields `INTERNATIONAL`, a different region within a country yields `INTERSTATE`, a different city within a region yields `INTERCITY` and a matching city yields `LOCAL`. The patient's chosen origin is private. The public list of eligible origins contains no patient associations.

Consent version `direct-v1` covers sharing the selected request with one provider organization. The case must have a revocation time exactly when its status is `WITHDRAWN`. Data retention and deletion schedules require separate approval before real data use. Demo state persists until local reset.

## Local onboarding checkpoint · 2026-12-20

StaffInvitation stores UUID id, tenantId, issuerId and recipientId, UTC createdAt and expiresAt, and nullable acceptedAt and revokedAt. Expiry is derived. Membership.teamAdmin marks the invitation management role. A database constraint requires read-level configAccess for that role and the API denies its branding commands.

## Access and identity · 2026-12-21

Membership.invitationId is nullable and unique. reviewedAt is a UTC millisecond optimistic concurrency token. revokedAt marks terminal access removal. PatientCredential stores salt, passwordHash, sealedSecret and the last consumed TOTP step. No raw factors are stored in the database.


## Local identity and directory checkpoint · 2026-12-21

PatientIdentity.subject contains a provider-specific digest. emailVerifiedAt and phoneVerifiedAt describe local proofs only. CaseRole.branchId limits queue scope and canReview enables case status changes within that scope.

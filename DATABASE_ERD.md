# Database relationships

[Prisma schema](apps/api/prisma/schema.prisma) and [SQL migrations](apps/api/prisma/migrations) describe the implemented slice. Solid edges are foreign keys. Dotted edges are logical references used by audit, event delivery and route eligibility.

```mermaid
erDiagram
  User ||--o| StaffCredential : secures
  User ||--o{ Session : authenticates
  User ||--o{ Membership : holds
  Organization ||--o{ Membership : grants
  Membership o|--o{ Session : scopes
  Organization ||--o{ Branch : operates
  Organization ||--o{ ConfigRevision : versions
  ConfigRevision o|..o{ AuditEvent : traces
  GeoLocation ||--o{ Branch : locates
  GeoLocation ||--o{ MarketRoute : origin
  GeoLocation ||--o{ MarketRoute : destination
  Branch ||--o{ Offer : publishes
  MarketRoute }o..o{ Offer : enables
  User ||--o{ CareCase : requests
  Offer ||--o{ CareCase : selected
  GeoLocation ||--o{ CareCase : origin
  User ||..o{ AuditEvent : acts
  CareCase o|..o{ AuditEvent : records
  CareCase ||..o{ OutboxEvent : emits
  OutboxEvent ||..o| EventReceipt : delivers
```

The session foreign key includes the member's user ID. Composite foreign keys bind each offer to its branch tenant and each request to the offer tenant. A patient belongs to no organization in the fixture data. The selected provider organization is the sole recipient. Consent timestamps and policy version are stored directly on each case.

PostgreSQL enforces row-level security on `CareCase`, `ConfigRevision` and `EventReceipt`, including for the non-superuser table owner. Every scoped case transaction sets both `mc.patient` and `mc.tenant` locally, leaving the unused one blank. Configuration transactions use a separate transaction-local `mc.config_tenant` scope. This grants no case access. The worker sets its tenant locally. An unset context matches no rows. The application must still authorize every scope assignment. The local migration and seed role `mc_app` owns the tables. The API and worker use separate non-owner roles.

The event and audit tables use logical identifiers so records can survive fixture removal. [Runtime grants](infra/runtime-grants.sql) permit `mc_api` to append audit events and enqueue outbox events matching a scoped case version and status. The API has no read grant on either event table. Outbox row policies restrict `mc_worker` to its selected tenant. The worker has no access to staff credentials, sessions or cases. The migration owner retains outbox maintenance access.

The API checks staff credentials and can update only the replay counter on that table. The latest accepted code step advances atomically with session issuance and audit insertion. Switching revokes the previous session and inserts a new one in a single transaction.

## Local onboarding checkpoint · 2026-12-20

Organization 1 → many StaffInvitation. User 1 → many issued invitations and User 1 → many received invitations. Acceptance creates one Membership for the organization and recipient through a database trigger. Membership.teamAdmin defaults to false.

## Access and identity · 2026-12-21

An accepted StaffInvitation links to at most one Membership through invitationId. A User may have one PatientCredential keyed by userId. A patient session has no membership.


## Local identity and directory checkpoint · 2026-12-21

Migrations 9–11 extend User → PatientCredential → PatientIdentity. A provider and subject identify one linked account. Each patient has at most one identity per provider. Branch → CaseRole → StaffInvitation → Membership uses tenant-qualified references and case visibility policies.


## Invited staff enrollment · 2026-12-21

Migration 12 adds StaffCredential.recoveryHashes (text array, empty for fixtures). reserve_staff reserves one unique synthetic User. pair_staff accepts the bound StaffInvitation through its existing trigger and inserts one credential. Recovery rotates credential material and revokes all User sessions. No direct User or Membership write grant was added to the API.


## Coordinator access history · 2026-12-21

Migration 13 indexes AuditEvent by tenantId, action and descending createdAt. The access_history function associates known invitation and membership action keys with the selected grant. No audit rows are rewritten.


## Branch role permissions and retirement · 2026-12-21

Migration 14 backfills CaseRole.permissions from canReview and enforces agreement between the canonical array and the compatibility flag. The migration owner backfills under an exclusive table lock and restores forced row-level security before commit. Migration 15 adds nullable CaseRole.retiredAt. StaffInvitation and Membership references survive retirement. The insert guard and retirement policy serialize conflicting operations.

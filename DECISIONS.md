# Architecture decisions

1. Use pinned TypeScript workspaces and a modular Nest API. Next apps share a contract and can evolve independently. A single PostgreSQL transaction covers state, audit and event writes.
2. Use a real embedded PostgreSQL cluster on loopback for hosts without Docker. Its generated credentials are private local files. Preserve the database across runs. Docker Compose is an alternate development path.
3. Keep the shared demo limited to the patient fixture. Staff authenticate with a generated password and time-based code. Switching memberships replaces the in-memory token. Both factors remain local to the test host, so a production identity provider and independent enrollment are still required.
4. Market routes are opt-in by origin, destination and service. Provider eligibility further narrows destinations. Same-city requests need no travel, insurance or intermediary. Kenya to India is a seeded example. Bangkok is discovery only.
5. Store nullable indicative prices in minor units. Never infer missing costs, eligibility or clinical quality. Financial commitments require separate immutable provider terms.
6. Use a PostgreSQL polling adapter for local outbox processing before queue integration. No external notifications. Configuration policy and OpenAPI client packages remain independent until their integration gates pass.
7. Dependency audit required updated NestJS and transitive minimums, including a major override for deepmerge-ts. Validate Prisma generation, deployment and tests after dependency updates. Revisit overrides when upstream constraints change.

## Local onboarding checkpoint · 2026-12-20

Restrict local onboarding to provisioned accounts and a fixed coordinator grant. Keep the existing PostgreSQL cluster and synthetic fixtures. Use private loopback services on Apple Silicon while Docker is absent. Treat the archived MinIO build as a disposable sandbox dependency.

## Access and identity · 2026-12-21

Revocation is terminal for the membership. Retain its history and never silently reactivate an existing grant. An individual synthetic patient can sign in without granting staff or organization privileges. Preserve shared demo access as an explicitly labeled sandbox.


## Local identity and directory checkpoint · 2026-12-21

Keep live identity exchange disconnected in the loopback demo. Distinct mock subjects and a fresh authenticator proof prevent automatic social account merges. Use immutable branch case roles in invitations. Group public profiles by the unique Branch.provider value, with no new private data endpoint. A paged catalog will require a separate complete profile query.


## Invited staff enrollment · 2026-12-21

Use the reserved new- namespace to separate initial staff invitations from ordinary cross-organization invitations and seeded accounts. Bind a proof to one invitation ID so reissuing an invitation cannot revive a pending pairing. Recovery rotates the whole code set.


## Branch role permissions and retirement · 2026-12-21

Preserve issued invitations when a role is retired. Administrators can revoke them explicitly. Retirement never grants broader access by default and keeps the original name for audit continuity. Preserve the legacy review flag during rolling upgrades. Permission names are a fixed application allowlist.

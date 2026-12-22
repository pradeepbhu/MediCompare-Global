# Security and privacy

## Development environment

MediCompare Global currently operates as a local synthetic implementation. Bind the marketplace, staff and API services to loopback, and use the generated local PostgreSQL database. The API startup guard requires demo mode outside production and checks the local database URL. The worker separately restricts startup to the expected local database, port and role. Keep generated credentials under the ignored local runtime paths. Do not share real patient records, personal identifiers, secrets or bearer tokens in issues, screenshots or recorded sessions.

## Implemented controls

| Control | Current implementation |
| --- | --- |
| Identity | Shared synthetic patient demo, staff password and single-use TOTP step, hashed bearer sessions and revocation on logout or membership switch |
| Permission and tenancy | Server-side permission map for patient and staff actions, active membership verification, derived tenant/owner scope, forced PostgreSQL RLS on care request and configuration revision rows |
| Branding configuration | Tenant-scoped access grants (draft, review, read), independent author/reviewer, version checks, serialized transitions, published-only active value and audited rollback drafts |
| Browser session | Bearer held in client memory and discarded on sign-out; same-origin API proxy; ERP clears request data when its session expires |
| Request validation | Typed input validators, UUID validation, whitelist and rejection of unexpected properties |
| Consent | One selected provider receives the consented request; version and timestamp recorded; withdrawal sets revocation timestamp and ends provider access |
| Mutation integrity | Request creation idempotency key, version-checked updates and allowed status transitions |
| Database integrity | Relational constraints link tenancy across branch, offer and care request; forced case RLS; application role without superuser or BYPASSRLS privileges |
| Audit and events | Session actions, case list access and case state changes recorded; mutation audit and outbox written in the same transaction |
| Worker | Local synthetic receipt processing, tenant-scoped receipt RLS and atomic receipt/consumption |
| Response handling | Request IDs, generic internal error messages, no API response caching and basic request limit |
| ERP web headers | Frame denial, MIME sniffing protection, no-referrer policy and disabled camera, microphone and geolocation permissions |

These are implementation-level controls. Consult PROGRESS.md and the test matrix for the verification record.

## Local access policy

| Action | Anonymous | Patient | Provider staff | Branding reviewer |
| --- | --- | --- | --- | --- |
| Search and browse catalog | Allowed | Allowed | Allowed | Allowed |
| Create consented care request | Denied | Allowed for eligible offer and enabled route | Denied | Denied |
| List care requests | Denied | Own requests | Tenant requests with current sharing consent | Denied |
| Start review, confirm or decline | Denied | Denied | Allowed transitions for currently shared tenant requests | Denied |
| Withdraw sharing | Denied | Own requests | Denied | Denied |
| Read branding history | Denied | Denied | Own tenant | Own tenant |
| Create branding or rollback draft | Denied | Denied | Own tenant with explicit draft grant | Denied |
| Approve and publish branding | Denied | Denied | Denied | Latest own-tenant draft or approved revision by another author |

Provider staff with case permissions operate on all branches of their own organization in the current slice. Provider access is revoked when the patient withdraws. Browser view state and disabled buttons are usability controls. All protected API operations derive their identity and permissions from the authenticated actor.

## Staff fixture boundary

The local CLI can read both factors from a mode-0600 synthetic fixture. This exercises authentication logic without proving possession of an independent device. Passwords are checked using scrypt. The database holds authenticated encrypted TOTP secrets bound to the user ID. Keep the local encryption key separate from database backups. Compromise of the development OS account compromises both factors. Production requires separate key custody, provisioning, rotation, recovery and distributed throttling.

The API has no read access to audit or outbox history. The worker cannot query staff credentials or case details. The migration process retains elevated access. A database session capable of setting arbitrary tenant context remains trusted, so database policy is defense in depth alongside server-side authorization.

## Security verification

- Run the workspace typecheck, lint, test and end-to-end commands documented in README.md.
- Include positive tests for a consenting patient request appearing in the intended provider queue and the provider reviewing it.
- Include negative tests for unauthenticated users, wrong-tenant staff, patient attempts to review, staff attempts to withdraw, stale versions, duplicate submissions, unsupported routes and withdrawn consent.
- Exercise PostgreSQL RLS under the application role with empty, patient, case-tenant and configuration-tenant scope, including connection reuse. Test configuration author/reviewer permission separation, stale versions, cross-tenant history isolation, reviewer case denial and reviewed rollback.
- Keep the generated test output with the development checkpoint. A control's presence in code does not establish the outcome of a test.

## Production security work

Before handling real data, replace shared patient access and local staff provisioning with verified identity, independent authenticator enrollment, access reviews and recovery. Establish TLS, secure cookie and CSRF controls or an equivalent reviewed token design, and a tested Content Security Policy. Use managed secrets with rotation and encrypted database/storage/backups. Migration ownership is separate from mc_api and mc_worker. Review runtime permissions, extend isolation to each sensitive table, protect audit records and apply least privilege.

Extend application protection with per-identity and per-route throttling, abuse detection, dependency and secret scanning, redacted structured logs, alerting, health checks and a documented incident-response process. Restrict sensitive exports and design retention/deletion, consent-grant and caregiver delegation workflows. Validate backup restoration and recovery objectives through drills. Document country-specific data and care obligations with qualified reviewers.

Clinical documents require a dedicated private storage and malware quarantine design. Integrations require explicit configuration, verified endpoints, credential rotation, signed webhooks, idempotency and replay protection. Notifications and analytics must minimize sensitive content. Clinical decision-making and provider approval remain with licensed providers.

Production launch requires independent security, legal, clinical and operational sign-off.

## Reporting a suspected security issue

For this local development repository, privately share the affected module, reproduction using synthetic fixtures, approximate time and sanitized request ID with the project maintainer. Avoid disclosing active tokens, credentials or medical details. Revoke affected sessions and preserve relevant audit records for investigation. A production incident contact, severity classification and response process must be established before a pilot.

## Access and identity · 2026-12-21

The runtime API cannot directly edit memberships. Only accepted read-level coordinators are reviewable. The worker has no review function or patient credential access. Local synthetic patient credentials use the same encrypted factor format as staff. Both factors come from one private fixture, so independent enrollment remains pending.


## Local identity and directory checkpoint · 2026-12-21

Codes are development-only local files. Restrict them to the current user. Challenges expire in five minutes with five attempts and grants in two minutes. They live in one API process. Restarting loses pending proofs. Shared deployment requires atomic shared expiry and throttling. Pairing and recovery codes, tokens, credentials and OTP files must stay out of traces, screenshots and logs. The sandbox has no assurance of real identity. Live callbacks and external delivery remain disabled.


## Invited staff enrollment · 2026-12-21

Only local synthetic new- accounts participate. A pending handle confers no access. The local terminal stands in for recipient delivery and anyone with local inbox access can claim a pending invitation. Never enable this mechanism for real staff. Challenges and pairing proofs expire after five minutes, allow five attempts and live in one API process. A crash can leave expired files that the reader rejects. Do not log response bodies, credentials or pairing keys.

A database transaction consumes the original invitation, checks the issuing administrator through the existing activation trigger, creates the scoped membership, stores the sealed authenticator and records the event. Recovery requires an active invited membership. Under the credential row lock, only a matching recovery digest permits rotation, invalidation of all other recovery codes and account-wide session revocation. Credential rotation and audit commit together. Production requires durable throttling, approved delivery, identity verification and an independently reviewed lost-factor process.


## Coordinator access history · 2026-12-21

The access_history database function checks the live administrator session, selected organization, accepted invitation and coordinator membership. It projects only allowlisted event names and times. The runtime has no general AuditEvent read grant. Tests exercise foreign session and tenant mismatch directly against the function.


## Branch role permissions and retirement · 2026-12-21

The branch role and tenant come from the active staff membership. The API requires case.read plus the requested action. Existing membership read-only restrictions still apply. A restrictive PostgreSQL update policy independently checks the role against the tenant and branch in transaction-local context. The application remains responsible for supplying authenticated context. Retirement uses a tenant-bound update policy and column-specific grants. A database trigger locks active role rows when issuing invitations. Retired role identifiers cannot create new invitations. No arbitrary permission expressions are evaluated.

# Local demonstration accounts

All identities, organizations, history and prices are synthetic. The database and web portals run on loopback for development. The local password and authenticator seeds are generated with cryptographic randomness and stored privately. Account usernames may be shared for development instructions.

## Setup and verification

From the repository root using pnpm 10.20.0:

1. Resume the existing database and apply pending migrations using the steps in [SETUP.md](SETUP.md). For an empty local database only, the setup provisions the original staff and patient fixtures.
2. Run `pnpm demo:accounts` against the existing host demonstration database. The command adds the four scoped and negative-test fixture identities, preserves existing credentials and access decisions, and writes `DEMO_CREDENTIALS.local.md` with mode 0600. This command requires the local database owner, the existing fixture key, and `DEMO_MODE=true` outside production.
3. With the host API running, use `pnpm demo:accounts --verify` to exercise actual sign-in, organization selection, permission checks, case scope, session rotation and logout. This consumes each account's current authenticator code and revokes the sessions issued by the verifier. The private document records the observed result for each fixture.
4. To sign in interactively, open the relevant portal and run `pnpm staff:code <account>` in a private terminal. The command reads the account's local password and current single-use TOTP. For the individual patient, `pnpm patient:code` is equivalent. Wait for the next time step after using a code.

The script records actual database identities and memberships. The generated credentials document contains passwords. It and the private files in `.local/` are excluded from source control and Docker builds. Never distribute them. The script is for the host database only; isolated Compose has separate synthetic fixtures and secrets.

## Marketplace and patient accounts

Open [Marketplace](http://127.0.0.1:3000), then My care.

| Username        | Role and scope                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `patient`       | Shared demonstration patient with public local demo sign-in. Read-only shared demonstration history.                                         |
| `patient-local` | Independent synthetic patient; password and one-time authenticator code required. Own eligible requests, case history and consent withdrawal. |

Anonymous users can browse, search and compare the available synthetic catalog. Individual patient sign-in is required for private individual history.

## Hospital and clinic ERP

Open the [staff workspace](http://127.0.0.1:3001). The existing membership scopes are whole tenants. No branch-specific or department-specific staff grant is implemented.

| Username         | Organization        | Membership and permissions                                                                              |
| ---------------- | ------------------- | ------------------------------------------------------------------------------------------------------- |
| `delhi`          | Indigo Grove Health | Active coordinator; case queue and review, brand read and draft/restore.                                |
| `delhi-admin`    | Indigo Grove Health | Active team administrator; invitations and review of accepted coordinator grants, including revocation. |
| `delhi-reviewer` | Indigo Grove Health | Active independent brand reviewer; read, approve and publish branding.                                  |
| `lucknow`        | Asterwind Care      | Active coordinator; case queue and review, read-only branding.                                          |
| `dubai`          | Palmglass Health    | Active coordinator; case queue and review, read-only branding.                                          |

Indigo Grove Health contains two Delhi branches. Asterwind Care and Palmglass Health are independent tenants. Jade Kite Care in Bangkok is discovery-only and has no sign-in credential.

## Custom roles and negative security testing

The additional fixtures are created in the dedicated development-only seed. The active properties below describe initial state. The generated private document reflects current state.

| Username         | Organization                           | Intended security scenario                                                                                                                         |
| ---------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `regional`       | Indigo Grove Health and Asterwind Care | Active multi-organization coordinator; switching replaces the session and changes tenant scope.                                                    |
| `desk-observer`  | Indigo Grove Health                    | Active case observer; same-tenant case reads, read-only branding, own invitation inbox. Case mutations denied.                                     |
| `desk-invitee`   | Asterwind Care                         | Active Lucknow coordinator; initial pending invitation to Indigo Grove Health, expiring after 24 hours. Pending access grants no Delhi membership. |
| `desk-suspended` | Indigo Grove Health                    | Suspended membership; sign-in rejected.                                                                                                            |
| `desk-revoked`   | Indigo Grove Health                    | Terminally revoked membership; sign-in rejected.                                                                                                   |

Provisioning leaves existing identities and invitations in their present state. If an invitation is accepted, revoked or expired during testing, use the authorized team administrator invitation workflow for eligible accounts. The seed never re-enables a removed membership.

## Mobile applications

Patient and partner clients use the shared API identities. The partner client supports staff sign-in, organization switching and read-only queue access. The patient client supports the available local patient flows described in its README. Both Metro servers run on loopback (8081 and 8082). Complete native account and navigation verification remains a separate test gate.

## Roles and portals awaiting implementation

The requirements include future platform super administrators, platform/country/regional administration, compliance and verification officers, platform and hospital finance staff, platform and organization support staff, hospital owners, branch managers, receptionists, doctors and assistants, clinic administrators, diagnostic centre administrators, facilitator owners and administrators, healthcare agents, travel partner administrators and coordinators, insurance partners, organization HR, managers and employees, auditors, analysts and delegated caregivers. There are no distinct login-enabled roles or dedicated portals for these positions yet. The regional fixture provides multi-tenant coordinator access within its explicit memberships. International journeys use the same patient identity; there is no separately implemented international patient role.

See [PERMISSION_MATRIX.md](PERMISSION_MATRIX.md) for the current server permissions, [PROGRESS.md](PROGRESS.md) for observed verification results and [TASKS.md](TASKS.md) for pending implementation.


## Local identity and directory checkpoint · 2026-12-21

Patient self-registration in My care is separate from seeded accounts. Use [local enrollment](SETUP.md) and an individual test authenticator. Email, phone and simulated social proofs do not grant staff roles. Generated patient credentials and recovery codes are never added to the fixture roster. The shared demo history is read only.


## Invited staff enrollment · 2026-12-21

The ERP now supports independent local enrollment through [staff activation](SETUP.md). Invited new- accounts set their own credentials and do not appear in the generated fixture document. The seeded admin and its authenticator remain separate in Docker and on the host.

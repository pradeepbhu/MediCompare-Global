# Local API guide

Use only synthetic data and loopback. Anyone on the local API can start a shared patient demo session. Staff sign-in checks a password and a time-based code. The same private local fixture supplies both factors, so access to that file permits staff sign-in. These fixtures are for development only.

Follow [setup](SETUP.md) for first use or resume. Run `pnpm setup:local` for pending migrations. Existing embedded databases skip the full seed. Run `npx pnpm@10.20.0 contract` to regenerate the [OpenAPI 3 document](apps/api/openapi.json) and client types. The API listens at `http://127.0.0.1:4000/v1` when started with `npx pnpm@10.20.0 --filter @medicompare/api dev`. Seed uses `mc_app` and API runtime uses `mc_api`. Both require `DEMO_MODE=true` and the local database `medicompare_demo` on port 55432. Production mode is refused.

## Routes

Send JSON bodies with `Content-Type: application/json`. Use `Authorization: Bearer <token>` on all protected calls. Web clients should keep the bearer token server-side or in a host-only HttpOnly cookie through their same-origin server proxy.

| Method and path | Access | Behavior |
| --- | --- | --- |
| GET /health | Public | Checks the database with a read query |
| GET /catalog | Public | Lists all six fixture cities and twenty illustrative offers, with enabled origin IDs per offer |
| POST /auth/demo | Public | Accepts only `{"account":"patient"}`. Returns a one-hour token, patient profile, empty memberships and null membership ID |
| POST /auth/login | Public | Accepts staff `account`, `password` and six-digit `code` as strings. Returns 201 with a one-hour token and session details |
| POST /auth/switch | Staff | Accepts `{"membershipId":"<uuid>"}`. Returns 201 with a replacement token and session details |
| GET /auth/session | Signed in | Returns `user`, `memberships` and `membershipId` |
| DELETE /auth/session | Signed in | Revokes this token and returns 204 |
| GET /cases | Patient or coordinator | Returns `items` and `next` in descending creation order. Pass the last cursor as `?after=<uuid>` for the next page of up to 100 |
| POST /cases | Patient | Creates a direct request for one selected offer and origin. Requires a fresh UUID in the `Idempotency-Key` header |
| PATCH /cases/{id} | Patient or coordinator | Applies an authorized status transition if the supplied integer version is current |
| GET /config | Staff | Returns the active tenant brand, access mode and all revisions newest first |
| POST /config | Draft author | Creates a new revision or copies a published one for fresh review |
| PATCH /config | Independent reviewer | Approves or publishes the latest revision |

## Staff sessions

Use a private local terminal to run `npx pnpm@10.20.0 staff:code regional` for the synthetic regional coordinator. See [permissions](PERMISSION_MATRIX.md) for the other staff accounts. Keep credentials out of logs, URLs and source files. Codes change every 30 seconds. The API accepts the current or immediately preceding time step only if newer than the last accepted step. A repeated login in the same step requires waiting for the next code.

The first active membership by creation time is selected at sign-in. The regional fixture starts in Delhi. Each membership includes `id`, `organization` and `configAccess`. Send the other membership ID to switch to Lucknow. The server verifies ownership and active status, invalidates the old token and retains the original expiry. Use the replacement token on subsequent requests. A current, inactive, missing or foreign membership ID returns 403. Arbitrary tenant fields are rejected.

## Tenant branding

All three routes return the same shape. The initial Delhi coordinator view is `{"brand":"MediCompare Global","access":"draft","history":[]}`. Each history entry includes a version number, brand and state. The active brand reflects the most recent publication. A draft or approval leaves it unchanged.

1. As `delhi`, post `{"brand":"Sample Clinic","expectedVersion":0}`. Use the latest history version for subsequent writes. The trimmed name must contain 1–60 characters and exclude control characters and angle brackets.
2. As `delhi-reviewer`, patch `{"version":1,"action":"approve"}`, then `{"version":1,"action":"publish"}`. Publication takes effect immediately. Only the latest revision can advance. A new draft supersedes earlier pending work.
3. To restore a previously published name after a second publication, post `{"restoreVersion":1,"expectedVersion":2}` as `delhi`. Review and publish version 3 separately. Older published revisions stay intact.

A stale version or invalid transition returns 409. Read the configuration again before retrying. The API accepts exactly one of `brand` and `restoreVersion`. The session determines the tenant and rights. Audit rows record the actor, transition, tenant, version and time.

## Direct request

1. Select a location and an offer whose `originIds` contain that location's UUID. An empty array means discovery only. The API rechecks both provider eligibility and the enabled route by origin, destination and service type.
2. Obtain explicit consent to share this request with the selected provider. Submit `{"originId":"<uuid>","offerId":"<uuid>","consent":true}`. A successful creation returns 201 with a case at version 1. Reusing the same key and details returns the current case. Changing details under that key returns 409.
3. Selected hospital staff can send `{"status":"REVIEWING","version":1}` and then `{"status":"CONFIRMED","version":2}` or choose `DECLINED`. Confirmation here acknowledges the request only. Clinical approval, quote acceptance, slot reservation and payment are outside this workflow.
4. The patient may send `{"status":"WITHDRAWN","version":3}` using the actual current version at any stage before withdrawal. The provider loses future access. The patient retains the case and the synthetic event history remains in the database.

## Errors and operation

The API sends `X-Request-ID`, disables caching and returns errors shaped like `{"code":"CONFLICT","message":"Reload the case","requestId":"<uuid>"}`. Handle 400 for invalid input and disabled routes, 401 for failed authentication or unavailable sessions, 403 for forbidden actions, 404 for absent or out-of-scope cases and 409 for stale versions or invalid transitions. A process-wide development limit allows 600 requests per minute. Staff password checks also have rolling one-minute limits of five attempts per account and 30 overall per process. Wait before retrying a 429. No client IP proxy trust or distributed limiting is configured.

Run `npx pnpm@10.20.0 --filter @medicompare/api test` against the seeded local database. Tests use a separate HTTP listener on a dynamic loopback port with the runtime role. The fixture owner creates and removes isolated test identities and cases. Seeded staff authentication counters remain untouched. Audit events, outbox entries and any local delivery receipts remain synthetic. Resetting the demo database removes this history.

## Local onboarding checkpoint · 2026-12-20

Authenticated staff and individually provisioned patients can use DELETE /v1/auth/sessions to invalidate all their sessions. The shared demo is denied. Session memberships include teamAdmin.

| Method and path | Behavior |
|---|---|
| GET /v1/invitations | Returns admin and items. Administrators see their organization history. Other staff see their own inbox |
| POST /v1/invitations | Administrator sends only account, a lowercase account identifier. Returns 201 or 409 for unavailable destinations |
| POST /v1/invitations/{id}/accept | Recipient accepts a pending invitation within 24 hours. Returns 204. Refresh session memberships before switching |
| DELETE /v1/invitations/{id} | Issuing organization administrator cancels a pending invitation. Returns 204 |

The API derives the organization from staff session state. There is no email delivery or arbitrary role assignment.

## Access and identity · 2026-12-21

| Route | Authorization and behavior |
|---|---|
| GET /v1/access-reviews | Active team administrator. Lists accepted coordinator grants with membership id, account, acceptedAt, active, reviewedAt and revokedAt |
| POST /v1/access-reviews/{id} | Send decision retain or revoke and the exact reviewedAt string from the list, initially null. Returns 204, 409 on stale or inactive records, 404 for unavailable targets, 403 for unauthorized roles |
| POST /v1/auth/patient | Provisioned individual synthetic patient. Accepts account, password and six-digit code. Returns 201 and a patient session without memberships. The shared demo identity cannot use this endpoint |


## Local identity and directory checkpoint · 2026-12-21

Under /v1/auth, POST register → verify → enroll for local email enrollment. POST recover starts replacement pairing with an unused recovery proof. POST identity/start takes provider and address. POST identity/verify takes challengeId, state and code and returns the action and a single-use grant. POST identity/signup requires grant, password and consent followed by enroll. POST identity/login and identity/link take grant and authenticator code. For linking include the same patient bearer throughout. See apps/api/openapi.json for schemas. POST /v1/invitations/roles accepts name, branchId and permissions for team administrators. Pass caseRoleId when inviting. Profile comparison consumes GET /v1/catalog.


## Invited staff enrollment · 2026-12-21

POST /v1/invitations as a team administrator with account beginning new- reserves a new synthetic identity. Existing eligible staff still accept through the signed-in inbox. In the development API POST requests under /v1/auth/staff implement these operations.

| Operation | Input | Output |
|---|---|---|
| start | account | challengeId |
| setup | challengeId, code, password | enrollmentId, organization, secret |
| recover | account, recoveryCode, password | enrollmentId, organization, secret |
| confirm | enrollmentId, code | codes (eight new recovery codes) |

Setup and recover are alternative steps before confirm. The API obtains the tenant from the invitation or active membership. A start response does not establish that an account exists. Confirmation does not create a session. Sign in separately via /v1/auth/login.


## Coordinator access history · 2026-12-21

GET /v1/access-reviews includes history per accepted membership. Each item contains kind (invited, accepted, activated, retained or revoked) and occurred (UTC timestamp). The array is newest first, limited to ten records. Older grants can have incomplete history. No general audit API or credential events are exposed.


## Branch role permissions and retirement · 2026-12-21

Team admins create roles at POST /v1/invitations/roles. Provide name, branchId and permissions. Valid sets are ["case.read"] and ["case.read", "case.review"]. The API normalizes order, rejects duplicates, unknown names and missing read permission, and accepts the legacy boolean canReview only when permissions is omitted. GET /v1/invitations lists active roles and both representations. DELETE /v1/invitations/roles/{id} returns 204 on retirement, 404 for missing, retired or foreign roles and 403 for non-admin staff. A role name remains reserved.

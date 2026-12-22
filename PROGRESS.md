# Verified checkpoint · 2026-12-21

## Current phase and task

User phases 1–3 and the master foundation gate remain open. Working parts of phases 4–7 exercise the foundation end to end. Resumed from main at 26e3051 after inspecting Git, services, the V2 master and saved regression logs. The 21 December recovery completed accepted coordinator access reviews, isolated Compose startup and synthetic patient sign-in. See the dated results below. The current local baseline has 15 migrations. Earlier dated checkpoints are historical. Patient web enrollment is locally tested. Independent local staff pairing and recovery are verified. Follow the newest dated entry for the next gate. Read the V2 master before resuming. No enterprise module is certified complete under the full quality gates.

## Implemented and verified locally

- pnpm and Turbo monorepo. Strict TypeScript, two Next apps, Nest API, Prisma/PostgreSQL, local worker, shared config policy, generated OpenAPI types and design tokens.
- Eight migrations and rerunnable synthetic seed. Six cities, four independent organizations, five branches and twenty sample offerings. Manual origin and destination, route and service eligibility. Bangkok remains discovery only.
- Anonymous search, like-service comparison, single-currency budget, consented patient request, provider review, patient withdrawal and staff access removal. Local session revocation, scoped case queries, PostgreSQL RLS, idempotency and version checks. The confirmation state acknowledges a request only.
- Tenant brand preview, version history, independent review and publication, restore as new draft. Case access denied to the Delhi reviewer. Other settings are not exposed by this workflow.
- Local simulated outbox receipts, duplicate handling, audit rows, CI definition and isolated physical-copy recovery check.

- Staff password and single-use local TOTP, throttling, organization switching, session and account logout, separate API and worker database grants. These were already present at 26e3051. The saved identity regression covered five migrations and 29 tests. The earlier three-migration snapshot was outdated.
- Migration 20261225000000_staff_invitations was applied to the running embedded cluster. Provisioned delhi-admin separately. Staff can invite eligible existing coordinators, cancel pending invitations or accept through a recipient inbox. A database trigger creates fixed coordinator access. No reset, full seed, replacement of working dependencies or commit.
- Private Redis, BullMQ dispatch and MinIO sandbox probes. Added local health and service commands and an isolated Compose alternative. Expo patient discovery, comparison and session saves. Partner staff login, organization switching and read-only queue.

## Files changed since 26e3051

- apps/api/prisma schema, migration and admin.ts, src/{app,auth,cases,config,invitations}.ts, test/api.test.ts, openapi.json, packages/api-client/src/schema.d.ts and infra/runtime-grants.sql.
- apps/erp-web/app/{page.tsx,invitations.tsx,globals.css}, e2e/{staff.ts,invitations.spec.ts}, apps/worker/src/{main,dispatch,dispatch.test}.ts, apps/{patient,partner}-mobile and package manifests.
- scripts/{postgres,postgres.test,staff-code,healthcheck,services,services-install,services.test,setup-local}.mjs, workspace YAML, lockfile, ESLint, ignore files, environment examples, Dockerfile, docker-compose.yml, infra guides, root setup, architecture, API, security, delivery and progress documents. The master specification is unchanged.

## Historical verification on macOS arm64 · 2026-12-20

| Check | Observed result |
|---|---|
| Prisma generate, migrate, admin provisioning and contract | Passed. Six migrations current. Existing credentials retained |
| pnpm check | Passed lint, typecheck, build and 33 tests including 14 API, 2 roles, 2 config, 4 worker and 11 Chrome. See ignored .local/resume-check.log |
| Additional focused runs | 2 private service tests, 3 mobile tests and 2 new missing-credential tests passed separately. Final lint passed and all 11 typecheck tasks passed |
| pnpm audit and pnpm audit --prod | No known advisories reported after targeted transitive overrides |
| pnpm healthcheck and infra:check | Web, ERP, catalog proxy, API, PostgreSQL, worker heartbeat, Redis, MinIO and both Metro servers healthy. Anonymous Redis and MinIO access denied |
| Native checks | Both Hermes exports for both platforms and both unsigned arm64 iOS simulator Debug builds passed. Mobile module smoke saw 6 locations and 20 offers, 6 local Delhi and 12 travel results. Unauthenticated queue returned 401 |
| Historical restore drill | Three-migration isolated physical copy passed before this increment. A six-migration drill still requires a downtime window |

## Corrections and decisions

The first invitation insert included an ungranted timestamp. A parameterized insert now uses the database default. A backdated expiry test now locates its invitation by ID. Missing offline Expo metadata required a targeted dependency fetch. Initial audit reported three moderate findings. Overrides address semver and minimatch. The MinIO vendor binary returned HTTP 410. A checksum-pinned Homebrew bottle is used for sandbox checks only. Upstream archival remains a maintenance risk. The offline Android attempt lacked the Kotlin plugin and required Gradle dependency resolution.

## Known issues and next steps

Docker is now running in the named Colima context. Hosted CI, device interaction, native accessibility, signing, production recovery and release readiness remain unverified. Synthetic staff factors share a local fixture. Patient access remains shared. Keep all services on loopback. See SETUP.md before restarting. Stop app processes before running builds or browser regression.

1. Implement independent authenticator enrollment, recovery, verified patient identity and scoped custom roles.
2. Extend admin inheritance, market configuration, catalog verification, nearby discovery and localization. Continue appointments, immutable quote revisions and secure document grants.
3. Follow TASKS.md and DEVELOPMENT_ROADMAP.md for ERP, CRM, travel, finance, full native journeys, analytics, AI, integrations, hardening and release gates. No real records, payments, external notifications or production deployment. Independent clinical, legal, operational and security review remains necessary.

## Previous checkpoint · 2026-12-20

The running database was reused successfully with the new credential guard. Live Chrome checks at 375 and 1366 pixels returned HTTP 200 on both web roots with visible headings and no horizontal overflow. The patient Android arm64 debug build passed after Gradle dependency resolution. Generated native directories and application binaries remain ignored. See SETUP.md for reproduction.

The partner Android arm64 debug build passed offline. The first patient APK preceded the backup policy edit. The first artifact check ran during regeneration and found the APK absent. After the cached rebuild, scripts/verify-native.sh passed on all four artifacts, including Android debug signature verification, backup disabled on both APKs, correct identifiers, arm64 and iOS local networking. Final pnpm healthcheck and git diff --check passed. Development servers were left running locally. The following entries supersede this checkpoint.

### Recovered interrupted workspace and validated Compose configuration · 2026-12-21

All six migrations current. ERP failed on the missing access-reviews component. Other host checks passed. Docker CLI 29.10.2, Compose 5.8.1 and Colima were already installed. Linked Homebrew plugins under the user CLI directory. docker compose config --quiet passed with an isolated ignored environment file. Engine verification pending.

### Restored ERP rendering and reviewed inherited page state · 2026-12-21

Implemented apps/erp-web/app/access-reviews.tsx and styles using the existing page.tsx integration. ERP typecheck and all host health checks passed. Decision persistence still awaits migration and integration tests.

### Applied additive access review migration seven and regenerated contract · 2026-12-21

20261226000000_access_reviews linked accepted invitations under forced RLS, indexed membership sessions and granted a restricted decision function. Preserved API controller and Prisma changes, updated infra/runtime-grants.sql, OpenAPI and generated types. db:generate, db:migrate and contract passed. No reseed.

### Verified isolated Docker engine and Compose CLI · 2026-12-21

Unprivileged Colima profile medicompare runs Docker Engine 29.5.2 without host mounts or a default context change. Compose now builds the database initializer into its image and guards repeated seeding. Quay returned 401 for MinIO and Docker Hub denied the alternate pull. Host MinIO remains healthy. First concurrent revoke test returned two conflicts. Investigating timestamp handling.

### Verified review decisions, stale writes and sibling access in PostgreSQL · 2026-12-21

Focused API test passed 1/1. Passing validated UTC wall time as text avoids a session-timezone shift during comparison to timestamp columns. Concurrent retain and revoke each yielded 204 and 409. Confirmed role and tenant denial, unaffected sibling session, invalidated target, no switch back and single audit rows.

### Passed end-to-end access review and regression · 2026-12-21

pnpm check passed lint, typechecks, builds and 40 tests (15 API, 4 worker, 4 runtime and credential guards, 2 config, 3 mobile, 12 Chrome). e2e/access-review.spec.ts and apps/api/test/browser-staff.ts verified acceptance, retain, cancellation, confirmed revocation and live desk sign-out using an isolated subject. Next implement individual patient access.

### Verified Compose database, queue and storage containers · 2026-12-21

docker-compose.yml uses an Alpine 3.23 signed MinIO package with an unprivileged service account after the registry denials. Gateway, Redis, PostgreSQL and MinIO all reported healthy on the isolated engine. Application images still building.

### Applied migration eight for independent synthetic patient credentials · 2026-12-21

Prisma generation, deployment, db:patient and contract passed. Added PatientCredential and restricted grants, dedicated fixture provisioning, local patient:code command and auth/patient with role checks. Shared demo remains distinct. Patient UI and isolation tests pending.

### Passed independent patient API isolation test · 2026-12-21

apps/api/test/api.test.ts verified one successful concurrent login, replay rejection, denied staff and demo paths, no membership, private case visibility, cross-patient withdrawal denial and logout. Targeted test 1 passed.

### Rebuilt and checked four local native artifacts · 2026-12-21

Incremental xcodebuild arm64 simulator builds and both offline Gradle assembleDebug builds succeeded. scripts/verify-native.sh passed on both APKs and simulator bundles. Interactive device flows remain unverified.

### Extended database privilege and service checks · 2026-12-21

scripts/runtime-roles.test.mjs and scripts/services.test.mjs passed 4/4, including worker denial on patient credentials and the access review function, protected review timestamps, empty invitation scope, service authentication and PID safeguards.

### Verified individual patient sign-in and history in Chrome · 2026-12-21

Marketplace My care and api.ts clear private results on expiry and prevent late history responses after logout. e2e/patient.spec.ts exercised sign-in and revoked-session clearing. pnpm check passed 42 tests including 16 API and 13 Chrome. Production dependency audit reported no known advisories. Independent authenticator enrollment remains pending.

### Verified complete isolated Compose startup · 2026-12-21

Eight services healthy with bootstrap exit 0. Marketplace, ERP, API health and proxied catalog responded HTTP 200 at 13000, 13001 and 14000. Used docker-compose.yml, Dockerfile and .dockerignore with independent state. This first image includes individual login. Rebuild pending for all-device logout.

### Verified account-wide patient logout API · 2026-12-21

Two focused API tests passed for staff rotation and individual patient logout. Shared demo denied, both individual sessions invalidated and another patient remained signed in. Generated contract updated.

### Verified repeat Docker startup and added healthcheck:compose · 2026-12-21

Rebuilt latest application image using cached installation. During startup the new check correctly failed until API and web readiness. Once ready it passed all eight services, bootstrap, four HTTP probes and three loopback-only bindings. PostgreSQL retained eight migrations and twenty offers. Redis returned NOAUTH and unsigned MinIO returned 403. Worker reported BullMQ.

### Passed latest host regression, audit and live checks · 2026-12-21

Final sign-out run in .local/signout-check.log passed lint, 11 typecheck tasks, 8 builds and 42 tests (4 root, 2 configuration, 4 worker, 3 mobile, 16 API, 13 Chrome). Production audit clean. Eight migrations current. Host dev resumed and pnpm healthcheck passed all 9 probes including both Metro servers.

### Verified native launches and Android discovery interactions · 2026-12-21

Created dedicated QA targets only. iOS 27.1 rejected the iPhone 16 profile. A supported iPhone 18 Pro with iOS 27.0 succeeded. Direct simulator launch with --initialUrl avoided the external URL prompt. Both apps rendered on both platforms. Android 37 with nearby-device permission denied loaded the synthetic catalog, compared two compatible offerings and displayed one session save. Expo reported manifest asset warnings. No native authenticated staff journey or comprehensive accessibility verification.

## Last verified checkpoint · 2026-12-21

Resumed the interrupted uncommitted changes on main at 26e3051. No commit, reset or host reseed. The V2 master checksum remained unchanged. See the dated entries for failures, fixes and individual results.

- Phase 2 identity and tenancy remains partial. Accepted coordinator access review, retain, terminal revocation, audit, tenant isolation, separate synthetic patient access and individual all-device logout passed the local gates. The review list intentionally excludes seeded staff and elevated roles.
- Changes include apps/api/src/{access-reviews,auth,app}.ts, Prisma schema, migrations seven and eight, patient provisioning, integration and browser fixtures, infra/runtime-grants.sql, contracts, both web apps, e2e/{access-review,patient}.spec.ts, Dockerfile, Compose, scripts, package manifests, runbooks, architecture and security documents. Captures are in docs/screenshots/2026-12-21.
- Final regression passed 42 tests, lint, typechecks and builds. Two additional service tests passed separately. The two role tests were also rerun and are already counted. Production dependency audit returned no known vulnerabilities. Both native platforms compiled and rendered. Native authenticated workflows and full accessibility testing remain open.
- Host and isolated Docker health checks passed after all builds. Host 3000, 3001, 4000, 8081, 8082 and private infrastructure remain running. Compose uses colima-medicompare on 13000, 13001 and 14000. The dedicated QA devices were stopped. Check free disk space before another large build. About 13 GiB remained at the last inspection. No existing artifacts or databases were removed.
- Next implement independent authenticator enrollment for individually provisioned identities. Require fresh proof, expire pending enrollment, confirm a new code before activation, protect against replay, invalidate affected sessions and record redacted audit events. Keep shared fixtures separate and cover recovery before pilot use. Continue scoped custom roles and the remaining phase gates in TASKS.md and DEVELOPMENT_ROADMAP.md.

### Applied enrollment migration nine and enforced read-only demo actions · 2026-12-21

Prisma generate and deploy passed on existing cluster. Added credential verification and consent timestamps, recovery digests, restricted patient activation function and membership caseReadOnly. Credentials document and variants ignored in Git and Docker before generation. Registration endpoints and permission tests in progress.

### Passed independent enrollment, recovery and restricted role API tests · 2026-12-21

Two focused PostgreSQL tests passed. Enrollment confirms a one-use email challenge and TOTP before creating a patient. Recovery rotates all codes, password and authenticator together, revokes sessions and rejects concurrent reuse. Shared demo and tenant observer writes were denied. A first typecheck flagged untyped fixture responses, subsequently corrected.

### Verified four additional demo accounts and private credentials inventory · 2026-12-21

Idempotent provisioning of desk-observer, desk-invitee, desk-suspended and desk-revoked passed. API fixture verification matched 12/12 expectations. Ten sessions signed in and logged out, suspended and revoked accounts returned 401. DEMO_CREDENTIALS.local.md and local factors are Git ignored, mode 0600. See DEMO_ACCOUNTS.md for scope.

### Passed browser registration through recovery and sign-out · 2026-12-21

e2e/enrollment.spec.ts passed on host Chrome. Tested consent, local email OTP, authenticator confirmation, replacement after recovery, login and all-device logout. Screenshots and traces disabled for secret-bearing flow.

### Applied additive branch role migration ten · 2026-12-21

Prisma generate and migrate succeeded. Composite branch and tenant keys, invitation and membership role references, restricted insertion and a restrictive case RLS policy were added. Route and UI verification pending.

### Passed scoped invitation and branch RLS test · 2026-12-21

Custom role test passed. Verified duplicate labels, administrator-only role creation, foreign branch denial, role snapshot on acceptance, read-only mutation denial, scoped API queue and SQL isolation. Role definitions are immutable and tests leave synthetic audit and role records.

### Passed first complete guest and authentication regression · 2026-12-21

pnpm check passed 19 API, 16 browser, 4 worker, 4 root, 3 mobile and 2 configuration tests (48 total), lint, typechecks and builds. Guest comparison and consent survive login and explicit request confirmation. Branch creation and observer browser controls verified. Credentials and traces excluded from enrollment. Missing offline jose metadata required a targeted filtered dependency fetch, which reused the phone validation library and added one package.

### Applied identity link migration eleven and added mobile My care · 2026-12-21

PatientIdentity binds one subject per provider to a patient credential. Prisma generation and migration passed. Mobile individual login, revalidation, history, pagination and logout passed four focused tests plus typecheck and lint. New native authenticated UI has not been exercised on device.

### Sandbox identity API focused verification · 2026-12-21

Migrations 9–11 applied locally. apps/api/src/enrollment.ts, oidc.ts, auth.ts, staff-credentials.ts and api.test.ts cover patient enrollment, recovery and provider proofs. Initial 429 resolved by checking session eligibility before address throttling. Both focused cases passed in .local/providers-focused2.log. Live providers disabled. Web verification pending.

### Verified sandbox sign-in regression and native patient builds · 2026-12-21

Pinned contract and check passed before provider profiles. 35 non-browser tests and 17 Chrome tests passed including e2e/providers.spec.ts, with lint, types and workspace builds. Production audit found no known vulnerabilities, separate service tests 2/2. Patient incremental iOS arm64 simulator and Android arm64 debug builds succeeded. Evidence in .local/providers-{check,audit,services}.log and .local/new-patient-{ios,android}.log. No live OAuth or device authentication test claimed.

### Guest provider profile comparison and infrastructure verification · 2026-12-21

apps/marketplace-web/app/{marketplace.tsx,provider-profile.tsx,globals.css} uses public listings grouped by unique branch provider. Focused build and e2e/profiles.spec.ts passed (1/1). Docker bootstrap exited 0, eight services healthy, 11 migrations present, Compose proxy and loopback checks passed on identity build. scripts/verify-native.sh confirmed all four artifacts. Refresh image after profile changes.

### Provider configuration boundary tests · 2026-12-21

Added ProviderFlow.configured in apps/api/src/oidc.ts and apps/api/test/oidc.test.ts. Corrected TS2345 from an optional test fixture lookup. Both local checks passed in .local/provider-config2.log including wrong state, spent state, endpoint, nonce and S256 checks. No remote requests. Live callback routing remains pending.

### Integrated regression and refreshed Compose image · 2026-12-21

Pinned pnpm check exited 0 with 37 non-browser tests and 18 Playwright checks, lint, types and builds (.local/latest-check.log). Rebuilt shared image and verified proxy, services and loopback. Host schema current with 11 migrations. Captured and inspected docs/screenshots/2026-12-21/{guest-profiles,sandbox-methods}.png. Updated setup, identity, API, permissions, architecture, data, testing, routing and backlog documents. Host restart and roster verification next.

### Restored host development services and verified all 12 fixture outcomes · 2026-12-21

Latest verified working tree on main based on 26e3051, uncommitted. Host healthcheck --infra --mobile passed for 3000, 3001, 4000, 8081, 8082, worker, PostgreSQL, Redis and MinIO. The pinned demo:accounts --verify recorded ten active logins and two expected 401 denials (.local/latest-verify.log). Refreshed ignored DEMO_CREDENTIALS.local.md, verified 0600. README.md and DEVELOPMENT_ROADMAP.md updated. git diff --check clean. 72 GiB available. No new live credentials or production actions. Next task in phase 2 is invitation-bound independent staff authenticator enrollment and audited recovery with replay and tenant tests. Native My care device testing, shared challenge storage, real provider onboarding and the remaining enterprise phases stay open.

### Applied staff enrollment migration 12 on host · 2026-12-21

Added StaffCredential recovery hashes and restricted reserve_staff and pair_staff functions in 20261231000000_staff_enrollment, Prisma schema and infra/runtime-grants.sql. Pinned generation and deploy passed (.local/staff-migrate.log). Services paused for regression. API tests pending.

### Invitation-bound staff API proof and recovery verification · 2026-12-21

apps/api/src/{staff-enrollment,invitations,enrollment,app}.ts and apps/api/test/api.test.ts. Fixed initial 401 test sequencing by preparing both recovery proofs before racing confirmations. Focused test passed (.local/pair-focused2.log). Verified revocation during pairing, reissue, single tenant membership, no admin access, one recovery winner, revoked session and audit. Regenerated OpenAPI and client schema.

### Verified staff challenge expiration and lockout · 2026-12-21

Focused API test in apps/api/test/api.test.ts passed (.local/pair-expiry.log). Five incorrect attempts or advancing time beyond five minutes removed the private code, prevented reuse and granted no membership.

### ERP activation and recovery browser verification · 2026-12-21

ERP page.tsx, staff-pairing.tsx, invitations.tsx, globals.css and e2e/staff-pairing.spec.ts. First integrated check passed 38 non-browser tests plus 19 Chrome tests (.local/pair-check.log). Docker shared image rebuilt. First health probe during startup reported incomplete status. After Compose wait completed, all services and gateway bindings passed. Confirmed 12 Docker migrations. Production audit found no known vulnerabilities.

### Cross-tenant first invitation protection and Docker layout checks · 2026-12-21

Both focused tests passed in .local/pair-tenants.log. A second synthetic organization admin received 409 on reservation attempts before and after revocation and 404 attempting to revoke the first tenant's invitation. On Docker port 13001 verified the local admin command, activation and recovery navigation at 390 and 1360 px without document overflow. Saved docs/screenshots/2026-12-21/staff-invite-{390,1360}.png without credentials.

### Isolated enrollment regression fixtures · 2026-12-21

The expanded API regression initially reached the shared login throttle (429). A test edit produced TS2304, corrected by factoring both tests into a separate Nest test instance and shared fixture. Both focused tests passed in .local/pair-isolated2.log without changing runtime limits. Updated API, setup, permission, security, routing and architecture docs.

### Restricted access history database projection and API tests · 2026-12-21

Migration 13 added access_history and a tenant/action/time index. Updated Prisma schema, infra/runtime-grants.sql and apps/api/src/access-reviews.ts. Focused API test passed (.local/history-focused.log) with four ordered decisions, only kind and timestamp returned, and a foreign admin denied by PostgreSQL even under a mismatched tenant setting. ERP browser regression pending.

### Staff enrollment regression with isolated API tests · 2026-12-21

Pinned check passed 39 non-browser tests and 19 Chrome tests including enrollment, lockout, scoped denial and session replacement in .local/pair-regression.log. This checkpoint predates the access history UI build.

### ERP access history regression and stack refresh · 2026-12-21

apps/erp-web/app/{access-reviews.tsx,globals.css}, e2e/access-review.spec.ts and generated API schemas updated. Pinned contract and check passed (.local/history-check.log) with 24 API, 4 root, 4 worker, 2 config, 5 mobile and 19 Chrome tests, 58 total. Separate service checks 2/2. Production audit reported no known vulnerabilities. Native artifact checks passed for both platforms and apps, no new device run. Host and Compose databases current at 13 migrations. Docker health and anonymous history denial passed. Host dev restored and healthcheck --infra --mobile passed.

### Verified staff lifecycle checkpoint on main at 26e3051 plus uncommitted changes · 2026-12-21

All 12 host demo roster checks passed in .local/staff-roster.log including both expected denials. Private ignored DEMO_CREDENTIALS.local.md regenerated at 0600. git diff --check passed. 72 GiB free. The local OTP inbox is development-only. No external delivery, live identity, production deployment or new native device testing. Next phase 2 task is tenant-defined case.read and case.review permission sets with deny-by-default checks, migration of existing branch grants and cross-tenant tests. Enterprise roadmap remains partial.

### Applied branch permission migration 14 on host · 2026-12-21

Updated Prisma CaseRole schema and 20270102000000_case_permissions migration. Client generation and migration deploy succeeded. Existing review flags backfilled in one transaction, preserving forced role RLS after owner backfill. Added a restrictive status update policy and legacy insert compatibility. Runtime tests pending.

### Verified explicit case permissions and scoped writes · 2026-12-21

Updated apps/api/src/{cases,invitations}.ts, API schema, generated client and apps/api/test/api.test.ts. Focused integration test passed in .local/permissions-focused.log. Verified malformed and contradictory permission sets denied, legacy input accepted, direct runtime-role update blocked, own branch review allowed and sibling branch denied.

### Role retirement and invitation concurrency checks · 2026-12-21

Applied migration 15 in 20270103000000_role_retirement and updated infra/runtime-grants.sql and Prisma. DELETE /v1/invitations/roles/:id is tenant scoped. The API and insert trigger serialize role usage with retirement. Focused API test passed (.local/retire-focus.log) with two simultaneous retirement requests, one audit record, rejection of new grants and successful activation of the prior invitation. Updated ERP role actions, API contract and E2E test. Full regression pending.

### Recovered regression fixture and verified Compose migrations · 2026-12-21

First full run failed with 401 in the new branch test because a previous all-device logout intentionally invalidated the shared patient session. Created a separate temporary session for this test and reran both together, 2/2 passed (.local/retire-session.log). Docker image refreshed, 15 migrations applied, CaseRole forced RLS confirmed, Compose proxy and services healthy. Host migration status current. Production audit found no known vulnerabilities.

### Verified branch role checkpoint on main at 26e3051 plus uncommitted changes · 2026-12-21

Pinned contract and check passed (.local/retire-final.log) including lint, types, builds, 24 API, 4 runtime, 4 worker, 2 config, 5 mobile and 19 browser tests (58 total). Two separate service tests and four native artifact checks passed. Verified the ERP role controls and retirement in e2e/access-review.spec.ts, including pending invitation acceptance. All 25 stored roles across four host organizations matched their previous flags at inspection. Host dev restored and healthcheck --infra --mobile passed. Compose health passed. All 12 fixture outcomes verified (.local/roles-verify.log). No new reusable credentials. API, setup, security, architecture, data, permission, decision, testing and roadmap docs updated. git diff --check clean. 72 GiB free. Scope limited to branch case read and review. Other enterprise permissions, live integrations and native device QA remain open. Next implement branch branding overrides with organization fallback, preview, independent approval, audit and rollback.

### Verified both Android clients on Pixel_10a · 2026-12-21

Added android scripts in root and both mobile package.json files, scripts/android.sh and SETUP.md after missing npm script. Pinned pnpm android installed both existing debug APKs on emulator-5554. Verified npm run android in both app folders, patient list of 20 synthetic offers, partner sign-in screen, loopback adb reverse mappings 4000/8081/8082. Dismissed nearby device prompt without granting access. Mobile tests 5/5, shell syntax and git diff --check passed. Screenshots in .local/pixel-{patient,catalog,partner}.png. No account login or full regression in this launcher-only increment. Branch branding remains next enterprise task.

### Branch branding storage migration 16 on host · 2026-12-21

Added tenant-qualified Branch references, scope-version primary key, inheritance marker and branch audit field in Prisma and 20270104000000_branch_branding. PostgreSQL restrictive policy limits revision visibility to the selected branch plus organization defaults and checks write scope. Generated client and deploy passed (.local/branch-migrate.log). Host API and web paused for integration, Metro retained.

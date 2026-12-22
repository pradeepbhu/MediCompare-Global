# Verification matrix

Run the README setup, then pnpm check with no app processes running. Test only with synthetic data. API tests start an ephemeral loopback Nest server. Browser tests use the built apps on 3000, 3001 and 4000. Test writes leave synthetic audit entries, outbox events, consent history and brand revisions. The browser branding test preserves the active name and skips if a human draft is pending. The API suite uses a separate temporary tenant for changes to brand values.

| Scenario | Coverage |
|---|---|
| Delhi → Delhi OPD | API journey and Chrome consent, staff review, withdrawal and removal |
| Azamgarh → Lucknow surgery | API journey and browser quote request form via domestic medical travel |
| Delhi → Lucknow | API interstate classification |
| Nairobi → Delhi and Dubai → Dubai | API international and local classifications |
| Delhi → Bangkok or Dubai | Unsupported direct request rejected. Assisted travel remains pending |
| Anonymous comparison | Chrome 390px and 1440px widths, two like services, no horizontal page overflow |
| Budget | Chrome transport and contingency computation and unknown price handling |
| Location permission denied | No automatic geolocation calls in current manual flows. Nearby permission UX pending |
| Insurance, schemes, RTL, native and travel adapter | Unimplemented, untested |
| Tenant ownership and session boundaries | PostgreSQL and HTTP tests for absent context, pool reuse, role escalation, deactivated membership, staff and patient isolation |
| Workflow correctness | Consent, retry collisions, stale versions, withdrawal, outbox and transaction-local worker receipts |
| Branding | Config policy tests, RLS, independent author, concurrency, audit, reviewed rollback, separate browser sessions |
| Accessibility | Automated axe WCAG A/AA rule subsets for both landing pages. Modal, keyboard, assistive tech and full manual conformance pending |
| Recovery | Offline cluster copy, SHA-256 content comparison, start on alternate port, count and denied-by-default RLS checks |
| Infrastructure | Local CLI exercised. Hosted CI, Docker, load, native builds, failover and production controls remain unverified |

The first browser run found duplicate button matches and was fixed by scoping selectors to the comparison bar. Axe found price-caption contrast and accessible brand naming issues. Both corrections were retested. No automated scanner establishes compliance.

## Local onboarding checkpoint · 2026-12-20

Check the invitation API for role denial, expiry, cancellation, acceptance and organization switching. The browser test creates and cancels a pending invitation when safe. Run node --test scripts/services.test.mjs with local services active. Mobile unit tests and exports exercise logic and bundling. Track native compilation and interactive device coverage separately in PROGRESS.md.

Use [native build instructions](SETUP.md) and `sh scripts/verify-native.sh` for Apple Silicon artifact verification. This checks packaged configuration independently of the Expo source files. Device acceptance and release signing are separate gates.

## Access and identity · 2026-12-21

The access review suite checks concurrent retain and revoke, stale decisions, hidden foreign grants, continued sibling access and browser sign-out after revocation. The patient API test checks simultaneous TOTP consumption, denied role crossover and separate case histories.

## Native smoke evidence

See [screenshots](docs/screenshots/2026-12-21) from dedicated QA devices. Both applications launched on iOS 27.0 and Android API 37 arm64 with local Metro. Android discovery, two-item comparison and the saved tab were exercised through ADB. Partner testing stopped at the sign-in screen. Screenshots contain synthetic data only.

For a dedicated iOS simulator, set SIM_ID to its exact identifier, install the corresponding simulator bundle and use the following launch arguments. Keep the host API and both Metro processes running.

```sh
xcrun simctl launch "$SIM_ID" com.medicompareglobal.patient -EXDevMenuIsOnboardingFinished YES --initialUrl http://127.0.0.1:8081
xcrun simctl launch "$SIM_ID" com.medicompareglobal.partner -EXDevMenuIsOnboardingFinished YES --initialUrl http://127.0.0.1:8082
```

For a dedicated Android emulator, install the debug APKs and forward ports 4000, 8081 and 8082 using adb reverse with the selected serial. The development links use the medicompare-patient and medicompare-partner schemes. Decline nearby-device discovery when testing the manual search path. Never use an existing personal device or display credentials in captures.


## Local identity and directory checkpoint · 2026-12-21

Run the pinned API tests for recovery races, scoped access, sandbox replay and provider configuration. Browser suites enrollment, providers and profiles exercise registration, repeat login and anonymous comparison. Sensitive enrollment tests disable video, screenshots and traces. Run scripts/verify-native.sh for artifact checks. This does not exercise the installed UI.


## Invited staff enrollment · 2026-12-21

The API tests exercise lockout, expiry, revocation between steps, cross-tenant reservation and revocation denial, recovery races, audit and session invalidation. e2e/staff-pairing.spec.ts uses a random synthetic handle and disables secret-bearing captures. Its final step revokes the new membership. The revoked record and audit history remain in the development database.


## Coordinator access history · 2026-12-21

The scoped review API test asserts the event sequence and response fields and invokes the database function with another tenant's administrator session. The access-review browser scenario expands the revoked grant and checks the latest event.


## Branch role permissions and retirement · 2026-12-21

The custom invited role test covers malformed permission input, legacy clients, a direct SQL update as the application role, positive and negative branch writes, and concurrent retirement. Run it alongside the individual patient factors test to catch accidental session sharing. The access-review browser scenario covers read-only defaults, role retirement and subsequent acceptance of the pending grant.

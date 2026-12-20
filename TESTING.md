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

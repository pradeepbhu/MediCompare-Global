# Organization hierarchy

## Current model

The local demonstration supports independent provider organizations with staff memberships, branches and care requests. Each organization is a tenant. Access to shared care requests requires an active staff membership and case permissions. A configuration-reviewer membership has branding permissions only. The fictional patient has a separate identity with ownership of their own requests.

```mermaid
flowchart TD
    P[Platform catalog and route policies]
    P --> O[Provider organization / tenant]
    O --> B[Provider branch]
    O --> M[Active staff membership]
    M --> U[Staff user]
    U --> S[Staff session bound to membership]
    B --> F[Eligible service offer]
    F --> C[Care request]
    I[Independent patient user] --> C
    C --> G[Consent to selected provider]
    G --> O
```

| Demo organization | Branches | Staff demo account | Request scope |
| --- | --- | --- | --- |
| Indigo Grove Health | Indigo Grove Hospital, Indigo Grove North | delhi | Both branches within the tenant, branding draft access |
| Indigo Grove Health | Indigo Grove Hospital, Indigo Grove North | delhi-reviewer | Branding approval and publication only |
| Asterwind Care | Asterwind Medical Centre | lucknow | Its own branch |
| Palmglass Health | Palmglass Hospital | dubai | Its own branch |
| Indigo Grove Health and Asterwind Care | Branches in one selected organization | regional | Case queue for active membership and read-only branding |
| Jade Kite Care | Jade Kite Hospital | None available in demo sign-in | Discovery only, requests disabled |

All organizations and provider names are fictional. Staff receive a membership-specific, revocable session from the demo API. The browser displays the organization returned by the API and sends the bearer token. The API resolves the active membership, checks permissions and applies tenant constraints on each case query, plus transaction-local PostgreSQL row-level security on the care request table. Branding configuration has a separate tenant scope and configuration access grants on memberships. A reviewer cannot query care requests.

Patient withdrawal records revocation and removes the care request from staff visibility. Staff analytics derive from the current shared request list. The regional staff account selects an active membership. A switch revokes the former token and issues a new one for that membership. Selection is constrained by the authenticated identity.

## Target hierarchy

```mermaid
flowchart TD
    Platform[Platform owner]
    Platform --> Country[Country operations assignments]
    Platform --> Tenant[Independent tenant organization]
    Tenant --> Legal[Legal entity]
    Legal --> Branch[Branch]
    Branch --> Department[Department]
    Department --> Team[Team]
    Team --> Membership[Membership]
    Membership --> Person[Staff identity]
    Country -. Scoped assignment .-> Tenant
    Patient[Patient / authorized caregiver] --> Consent[Specific consent or delegation grant]
    Consent --> Tenant
    Tenant -. Explicit case sharing grant .-> Partner[Separate partner tenant]
```

| Target layer | Purpose |
| --- | --- |
| Platform | Marketplace, catalog policy, tenant governance and scoped operations |
| Country operations | Explicit geographic oversight assignments with limited permission atoms |
| Tenant | Independent authorization, ownership, configuration, reporting and billing boundary |
| Legal entity | Contracts, reporting entity and tax registration within a tenant |
| Branch | Provider location and operational capacity |
| Department | Service areas and responsibility for assigned workflows |
| Team | Queue assignments, delegated authority and reporting lines |
| Membership | Association of a staff identity to an organization, role and explicit scope |

Hospital groups, facilitators and travel companies remain independently administered tenants. A country assignment and an organizational reporting relationship confer no automatic patient or clinical record access. The patient and caregiver identities maintain consent and delegation outside the employment hierarchy.

Future work introduces legal entities, departments, teams, cost centers, reporting managers, branch-scoped role assignments, country assignments, delegated authority and an expandable organization chart with scoped search and aggregate headcount. The authority of each role and assignment will be evaluated server-side. A partner case-sharing grant must specify recipient, permitted resources, purpose, expiry and revocation. Clinical content stays outside organizational charts.

## Hierarchy verification

- Each staff session is linked to one active membership and its tenant.
- Listing and updating care requests derive scope from the authenticated actor.
- Composite database relationships associate an offer with its own branch and tenant, and a care request with its offer and tenant.
- Patient withdrawal removes the care request from future provider reads.
- Verify cross-tenant access denial, patient isolation, membership revocation and connection reuse in integration tests before advancing the foundation gate.
- Legal entities, reporting delegation, branch-restricted staff, partner sharing and the organization chart require subsequent schema, API and authorization tests.

## Local onboarding checkpoint · 2026-12-20

An organization administrator can invite an eligible existing coordinator of another organization. Acceptance adds an independent membership. It does not transfer ownership or combine case lists. Staff must explicitly switch active organization.

## Access and identity · 2026-12-21

Access reviews cover accepted coordinator grants in one active organization. Revocation leaves all other organizations intact and does not change ownership or reporting relationships.

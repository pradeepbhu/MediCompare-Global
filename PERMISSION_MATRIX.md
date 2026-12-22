# Implemented permissions

The server resolves each bearer token to its user and optional active membership on every request. It takes the tenant from that membership. Unsupported accounts and actions are denied. This matrix describes the local direct-care slice.

| Action | Anonymous | Patient | Hospital coordinator |
| --- | --- | --- | --- |
| Read catalog and health | Yes | Yes | Yes |
| Start shared demo patient session | Yes | Yes | Yes |
| Start staff session | Requires password, current or preceding unused time step and active membership | Same | Same |
| Switch organization | No | No | Own other active membership only, with token rotation |
| Inspect or revoke session | No | Own token | Own token |
| `case.create` | No | Own identity, eligible offer and explicit consent | No |
| `case.read` | No | Own requests, including withdrawn | Active membership in recipient tenant, consent still active |
| `case.review` | No | No | Same scope as staff read |
| `case.withdraw` | No | Own active consent only | No |
| Edit memberships, publish prices or export audit data | No | No | No |

## Configuration rights

| Account | Access | Brand actions in own tenant | Case actions |
| --- | --- | --- | --- |
| `delhi` | draft | Read, draft, restore as draft | Coordinator |
| `delhi-admin` | Team invitations | None | None |
| `delhi-reviewer` | review | Read, approve, publish | None |
| `lucknow`, `dubai` | read | Read | Coordinator |
| `regional` | read | Read | Coordinator in Delhi or Lucknow, one at a time |
| Patient or anonymous | None | None | As above |

The brand reviewer has the staff profile and personal session controls. The reviewer cannot read, create or update any case. The membership sets configuration access. The application policy and database constraints prevent an author from reviewing or publishing their own revision. Restoration requires a fresh approval and publication.

## Case boundaries

The two Delhi branches share one tenant. The Lucknow and Dubai staff accounts have separate tenant scopes. Bangkok is discovery only. Bangkok has no staff credentials. Staff sign-in selects the earliest active membership. The regional coordinator starts in Delhi. Switching replaces the session token and preserves its original expiry. Cross-tenant and cross-patient identifiers yield the same 404 as missing cases. A disallowed role action yields 403.

The staff workflow permits `REQUESTED → REVIEWING → CONFIRMED` or `REQUESTED → REVIEWING → DECLINED`. Patient withdrawal is terminal and hides the request from subsequent staff reads and updates. Each accepted change increments the row version and appends an audit event and an outbox event in the same transaction.

The [API integration tests](apps/api/test/api.test.ts) exercise role checks, cross-tenant and cross-patient denial, revocation, membership deactivation, concurrency and pooled connection scope. They also cover one-time code replay and concurrent organization switches. Additional role templates, branch-specific grants, independent MFA enrollment, recovery and delegated access remain pending. The shared patient fixture is accessible to any local caller.

## Local onboarding checkpoint · 2026-12-20

Only a team administrator can issue or cancel pending invitations for the active organization. This role cannot use case or brand routes. Staff inboxes are recipient scoped. Acceptance creates coordinator access without review or administrator privileges. Patients have no invitation rights.

## Access and identity · 2026-12-21

Only active team administrators may list or decide accepted coordinator grants in their own organization. Seeded staff, reviewers and administrators are excluded. A revoked membership cannot switch back or be invited again. The patient-local fixture has patient permissions solely on its own requests.


## Local identity and directory checkpoint · 2026-12-21

Guests may compare published branch listings. Shared patient history cannot submit or withdraw cases. Individual patients can manage their own requests. Linking requires the same patient session and fresh TOTP. Team admins define branch case roles within their tenant. Accepted roles constrain case reads to that branch and permit status review only when explicitly granted. Neither provider login nor case roles confer team administration.


## Invited staff enrollment · 2026-12-21

Only a team admin can reserve a synthetic staff account. A pending invitee has no membership. A different tenant cannot reissue an unclaimed name. Successful pairing grants the selected invitation scope and no team administration. Recovering access preserves current memberships and cannot reactivate a revoked membership.


## Coordinator access history · 2026-12-21

Team administrators can expand Access history for accepted coordinator grants in their current organization, including revoked grants. Staff, patients and other tenants cannot read this history.


## Branch role permissions and retirement · 2026-12-21

| Branch permission | Authorized behavior |
|---|---|
| case.read | Read visible cases at the assigned branch. Required for all branch roles. |
| case.review | Change status following the existing transition rules, only with case.read. |

The team administrator can retire a role for future invitations. Existing invitations retain their original scope. Revoke pending invitations separately and use Access reviews to remove accepted grants. Branch permissions never confer administration or case withdrawal.

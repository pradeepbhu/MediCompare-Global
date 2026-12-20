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
| `delhi-reviewer` | review | Read, approve, publish | None |
| `lucknow`, `dubai` | read | Read | Coordinator |
| `regional` | read | Read | Coordinator in Delhi or Lucknow, one at a time |
| Patient or anonymous | None | None | As above |

The brand reviewer has the staff profile and personal session controls. The reviewer cannot read, create or update any case. The membership sets configuration access. The application policy and database constraints prevent an author from reviewing or publishing their own revision. Restoration requires a fresh approval and publication.

## Case boundaries

The two Delhi branches share one tenant. The Lucknow and Dubai staff accounts have separate tenant scopes. Bangkok is discovery only. Bangkok has no staff credentials. Staff sign-in selects the earliest active membership. The regional coordinator starts in Delhi. Switching replaces the session token and preserves its original expiry. Cross-tenant and cross-patient identifiers yield the same 404 as missing cases. A disallowed role action yields 403.

The staff workflow permits `REQUESTED → REVIEWING → CONFIRMED` or `REQUESTED → REVIEWING → DECLINED`. Patient withdrawal is terminal and hides the request from subsequent staff reads and updates. Each accepted change increments the row version and appends an audit event and an outbox event in the same transaction.

The [API integration tests](apps/api/test/api.test.ts) exercise role checks, cross-tenant and cross-patient denial, revocation, membership deactivation, concurrency and pooled connection scope. They also cover one-time code replay and concurrent organization switches. Additional role templates, branch-specific grants, independent MFA enrollment, recovery and delegated access remain pending. The shared patient fixture is accessible to any local caller.

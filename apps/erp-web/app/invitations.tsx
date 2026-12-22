"use client";

import { useState } from "react";

type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export type Invitation = {
  id: string;
  organization: string;
  scope: string;
  account: string;
  expiresAt: string;
  status: InvitationStatus;
};

export type InvitationInbox = {
  admin: boolean;
  items: Invitation[];
  branches: { id: string; provider: string }[];
  roles: {
    id: string;
    name: string;
    branchId: string;
    permissions: ("case.read" | "case.review")[];
  }[];
};

export type InvitationAction =
  | {
      type: "role";
      name: string;
      branchId: string;
      permissions: ("case.read" | "case.review")[];
    }
  | { type: "send"; account: string; caseRoleId?: string }
  | { type: "accept" | "revoke" | "retire"; id: string };

const statusLabels: Record<InvitationStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  revoked: "Revoked",
  expired: "Expired",
};

const statusStyles: Record<InvitationStatus, string> = {
  pending: "requested",
  accepted: "confirmed",
  revoked: "declined",
  expired: "withdrawn",
};

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function Invitations({
  inbox,
  organization,
  admin,
  loading,
  updating,
  change,
}: {
  inbox: InvitationInbox | null;
  organization: string;
  admin: boolean;
  loading: boolean;
  updating: boolean;
  change: (action: InvitationAction) => Promise<boolean>;
}) {
  const [account, setAccount] = useState("");
  const [role, setRole] = useState("");
  const busy = loading || updating;
  const selectedRole = inbox?.roles.find((item) => item.id === role);
  const unavailable = !!role && !selectedRole;
  const valid = !unavailable && /^[a-z0-9-]{1,64}$/.test(account.trim());
  const pending = inbox?.items.filter(
    ({ status }) => status === "pending",
  ).length;

  return (
    <div className="invitations">
      {admin && (
        <section
          className="panel invitation-form-panel"
          aria-labelledby="invite-heading"
        >
          <div className="panel-header">
            <div>
              <h2 id="invite-heading">Invite a staff account</h2>
              <p>Select the access granted on acceptance at {organization}.</p>
            </div>
          </div>
          <form
            className="invitation-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (valid && !busy && inbox?.admin) {
                if (
                  await change({
                    type: "send",
                    account: account.trim(),
                    caseRoleId: role || undefined,
                  })
                ) {
                  setAccount("");
                }
              }
            }}
          >
            <label htmlFor="invite-role">Access on acceptance</label>
            <select
              id="invite-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              disabled={busy || !inbox?.admin}
            >
              <option value="">
                Coordinator · All branches · Review requests
              </option>
              {unavailable && (
                <option value={role} disabled>
                  Role unavailable. Choose access again.
                </option>
              )}
              {inbox?.roles?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ·{" "}
                  {inbox.branches.find((b) => b.id === item.branchId)?.provider}{" "}
                  ·{" "}
                  {item.permissions.includes("case.review")
                    ? "Review"
                    : "Read only"}
                </option>
              ))}
            </select>
            {selectedRole && (
              <div className="config-note">
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      window.confirm(
                        "Retire " +
                          selectedRole.name +
                          " from future invitations? Pending invitations and existing access will remain valid. The name stays reserved.",
                      )
                    ) {
                      await change({ type: "retire", id: selectedRole.id });
                    }
                  }}
                >
                  Retire selected role
                </button>
              </div>
            )}
            <label htmlFor="invite-account">Staff account</label>
            <div className="invitation-form-fields">
              <input
                id="invite-account"
                placeholder="e.g. staff-account"
                value={account}
                required
                maxLength={64}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy || !inbox?.admin}
                onChange={(event) => setAccount(event.target.value)}
                aria-describedby="invite-help"
              />
              <button
                className="button primary"
                type="submit"
                disabled={!valid || busy || !inbox?.admin}
              >
                Send invitation
              </button>
            </div>
            <p id="invite-help" className="config-note">
              Enter an existing staff account or create a synthetic account
              beginning with new- followed by 3–48 lowercase letters, digits or
              hyphens. New staff select Activate invitation on the sign-in
              screen. Existing staff use their workspace inbox. Invitations
              expire after 24 hours.
            </p>
          </form>
          <details className="custom-role">
            <summary>Create a branch role</summary>
            <form
              className="invitation-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget,
                  data = new FormData(form);
                if (
                  await change({
                    type: "role",
                    name: String(data.get("roleName")).trim(),
                    branchId: String(data.get("branchId")),
                    permissions: data.has("review")
                      ? ["case.read", "case.review"]
                      : ["case.read"],
                  })
                )
                  form.reset();
              }}
            >
              <p className="config-note">
                Roles apply to new invitations. Each role is limited to one
                branch. Create a new role if access requirements change.
              </p>
              <label htmlFor="role-name">Role name</label>
              <input
                id="role-name"
                name="roleName"
                required
                minLength={3}
                maxLength={48}
                placeholder="Outpatient observer"
                pattern="[A-Za-z][A-Za-z0-9 \-]{1,46}[A-Za-z0-9]"
              />
              <label htmlFor="role-branch">Branch</label>
              <select id="role-branch" name="branchId" required>
                <option value="">Choose one branch</option>
                {inbox?.branches?.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.provider}
                  </option>
                ))}
              </select>
              <fieldset className="case-permissions">
                <legend>Branch permissions</legend>
                <label className="role-check">
                  <input type="checkbox" checked disabled /> View care requests
                  (required)
                </label>
                <label className="role-check">
                  <input type="checkbox" name="review" /> Review and change
                  request status
                </label>
              </fieldset>
              <button
                className="button secondary"
                type="submit"
                disabled={busy || !inbox?.admin}
              >
                Create role
              </button>
            </form>
          </details>
        </section>
      )}
      <section
        className="panel invitation-list-panel"
        aria-labelledby="invitation-list-heading"
        aria-busy={busy}
      >
        <div className="panel-header request-header">
          <div>
            <h2 id="invitation-list-heading">
              {admin ? "Sent invitations" : "Your invitations"}
            </h2>
            <p>
              {admin
                ? "Track invitations issued by your organization."
                : "Accept an invitation to join the organization. Use the organization selector to switch workspaces."}
            </p>
          </div>
          {pending !== undefined && (
            <span className="panel-tag">{pending} pending</span>
          )}
        </div>
        {loading && !inbox ? (
          <div className="empty-state" role="status">
            Loading invitations…
          </div>
        ) : !inbox ? (
          <div className="empty-state">
            Invitations are unavailable. Refresh to try again.
          </div>
        ) : inbox.items.length === 0 ? (
          <div className="empty-state">
            <strong>No invitations yet</strong>
            <p>
              {admin
                ? "Sent invitations will appear here."
                : "Invitations to join other organizations will appear here."}
            </p>
          </div>
        ) : (
          <ul className="invitation-list">
            {inbox.items.map((item) => (
              <li key={item.id} className="invitation-row">
                <div className="invitation-identity">
                  <span className="invitation-avatar" aria-hidden="true">
                    {(admin ? item.account : item.organization)
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <div>
                    <strong>{admin ? item.account : item.organization}</strong>
                    <span>{item.scope}</span>
                  </div>
                </div>
                <div className="invitation-expiry">
                  <span>Expiry</span>
                  <time dateTime={item.expiresAt}>
                    {dateFormat.format(new Date(item.expiresAt))}
                  </time>
                </div>
                <div className="invitation-state">
                  <span
                    className={`status status-${statusStyles[item.status]}`}
                  >
                    <span aria-hidden="true" />
                    {statusLabels[item.status]}
                  </span>
                </div>
                <div className="invitation-actions">
                  {item.status === "pending" && inbox.admin === admin && (
                    <button
                      className={`button ${admin ? "outline-danger" : "primary"}`}
                      disabled={busy}
                      onClick={() =>
                        void change({
                          type: admin ? "revoke" : "accept",
                          id: item.id,
                        })
                      }
                    >
                      {admin ? "Revoke invitation" : "Accept invitation"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

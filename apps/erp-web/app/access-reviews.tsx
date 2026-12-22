"use client";
import { useState } from "react";

const events = {
  invited: "Invitation sent",
  accepted: "Invitation accepted",
  activated: "Staff account activated",
  retained: "Access retained",
  revoked: "Access revoked",
};
type Grant = {
  history: { kind: keyof typeof events; occurred: string }[];
  id: string;
  account: string;
  scope: string;
  acceptedAt: string;
  reviewedAt: string | null;
  revokedAt: string | null;
  active: boolean;
};
export type AccessReviewList = { items: Grant[] };
export type AccessReviewAction = Pick<Grant, "id" | "reviewedAt"> & {
  decision: "retain" | "revoke";
};
const dates = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
function stamp(value: string | null) {
  return value ? (
    <time dateTime={value}>{dates.format(new Date(value))}</time>
  ) : (
    "Not yet reviewed"
  );
}

export function AccessReviews({
  reviews,
  organization,
  loading,
  updating,
  change,
}: {
  reviews: AccessReviewList | null;
  organization: string;
  loading: boolean;
  updating: boolean;
  change: (action: AccessReviewAction) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<Grant | null>(null);
  if (loading) return <p role="status">Loading coordinator access…</p>;
  if (!reviews)
    return <p>Access reviews are unavailable. Use Refresh to try again.</p>;
  const active = reviews.items.filter((i) => i.active).length;
  return (
    <section
      className="panel"
      aria-label="Accepted invitations"
      aria-busy={updating}
    >
      <div className="panel-header">
        <div>
          <h2>Invited coordinators</h2>
          <p>
            {organization} · {active} active · {reviews.items.length - active}{" "}
            inactive
          </p>
        </div>
      </div>
      {!reviews.items.length && (
        <p className="review-empty">
          No accepted invitations yet. Coordinators appear here when they join.
        </p>
      )}
      <ul className="invitation-list">
        {reviews.items.map((row) => {
          const { id, account, active, reviewedAt, revokedAt } = row;
          const decide = (decision: AccessReviewAction["decision"]) => {
            setConfirm(null);
            void change({ id, reviewedAt, decision });
          };
          return (
            <li className="access-review-row" key={id}>
              <div>
                <strong>{account}</strong>
                <div>{row.scope}</div>
                <details className="membership-history">
                  <summary>Access history</summary>
                  {row.history.length ? (
                    <ol aria-label="Latest access events">
                      {row.history.map(({ kind, occurred }, index) => (
                        <li key={index}>
                          {events[kind]}
                          <br />
                          {stamp(occurred)}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p>No recorded events.</p>
                  )}
                  {row.history.length === 10 && (
                    <small>Showing the latest 10 events.</small>
                  )}
                </details>
                <div className="review-state">
                  {active ? "Active" : revokedAt ? "Revoked" : "Inactive"}
                </div>
              </div>
              <div>
                Accepted
                <br />
                {stamp(row.acceptedAt)}
              </div>
              <div>
                {revokedAt ? "Revoked at" : "Last reviewed"}
                <br />
                {stamp(revokedAt ?? reviewedAt)}
              </div>
              {active &&
                (confirm === row ? (
                  <div
                    className="review-confirm"
                    role="group"
                    aria-label="Confirm removal"
                  >
                    <p>
                      End {account}’s access to {organization}? This signs them
                      out here immediately. Their other organizations are
                      unaffected. You can’t undo this here.
                    </p>
                    <button
                      className="button secondary"
                      disabled={updating}
                      onClick={() => setConfirm(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="button danger"
                      disabled={updating}
                      onClick={() => decide("revoke")}
                    >
                      Confirm revocation
                    </button>
                  </div>
                ) : (
                  <div className="review-actions">
                    <button
                      className="button primary"
                      disabled={updating}
                      onClick={() => decide("retain")}
                    >
                      Retain access
                    </button>
                    <button
                      className="button secondary"
                      disabled={updating}
                      onClick={() => setConfirm(row)}
                    >
                      Revoke access
                    </button>
                  </div>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { canViewQueue } from "./api.ts";

test("queue is gated by actual active membership permissions", () => {
  const membership = {
    id: "a",
    organization: "Synthetic Hospital",
    configAccess: "read",
    teamAdmin: false,
  };
  const session = {
    user: {
      role: "STAFF",
      name: "Synthetic Staff",
      organization: "Synthetic Hospital",
    },
    membershipId: "a",
    memberships: [membership],
  };
  assert.equal(canViewQueue(session), true);
  assert.equal(canViewQueue({ ...session, membershipId: "b" }), false);
  assert.equal(
    canViewQueue({ ...session, user: { ...session.user, role: "PATIENT" } }),
    false,
  );
  assert.equal(
    canViewQueue({
      ...session,
      memberships: [{ ...membership, teamAdmin: true }],
    }),
    false,
  );
  assert.equal(
    canViewQueue({
      ...session,
      memberships: [{ ...membership, configAccess: "review" }],
    }),
    false,
  );
});

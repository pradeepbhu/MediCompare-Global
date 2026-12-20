import { test } from "node:test";
import assert from "node:assert/strict";
import { draft, approve, publish, resolveSettings, restore } from "./config.ts";
const tenant = { level: "tenant", id: "a" } as const;
const user = { level: "user", id: "u" } as const;
const grants = [tenant, user].flatMap((scope) =>
  (["draft", "approve", "publish"] as const).map((action) => ({
    scope,
    action,
  })),
);
const maker = { id: "one", grants },
  reviewer = { id: "two", grants };
const row = draft(maker, tenant, 1, { theme: "dark", brand: "A" });
const live = publish(reviewer, approve(reviewer, row), 10);
test("strict allowlist, approval and scope", () => {
  assert.throws(() => draft(maker, tenant, 2, { mfa: false }));
  assert.throws(() => draft(maker, tenant, 2, { comparisonLimit: 5 }));
  assert.throws(() => draft(maker, user, 2, { brand: "Override" }));
  assert.throws(() => approve(maker, row));
  assert.throws(() => approve({ ...reviewer, grants: [] }, row));
  assert.throws(() => publish(reviewer, row, 10));
});
test("scope precedence, activation time and restoration review", () => {
  const personal = publish(
    reviewer,
    approve(reviewer, draft(maker, user, 1, { theme: "light" })),
    20,
  );
  const history = [personal, live, restore(maker, live, 3)];
  assert.equal(history[2].state, "draft");
  assert.equal(resolveSettings({ tenant: "a" }, history, 9).theme, "light");
  assert.equal(resolveSettings({ tenant: "a" }, history, 10).theme, "dark");
  assert.equal(resolveSettings({ tenant: "b" }, history, 20).theme, "light");
  assert.deepEqual(resolveSettings({ tenant: "a", user: "u" }, history, 20), {
    theme: "light",
    brand: "A",
    comparisonLimit: 4,
  });
});

import { test, expect } from "@playwright/test";
import { staffLogin } from "./staff";

test("admin sends a scoped invitation and revokes it before the recipient can accept", async ({
  page,
  context,
}) => {
  test.setTimeout(100000);
  const desk = "http://127.0.0.1:3001";
  await page.goto(desk);
  let caseFetch = false;
  page.on("request", (req) => {
    if (req.url().includes("/v1/cases")) caseFetch = true;
  });
  await staffLogin(page, "delhi-admin");
  await expect(
    page.getByRole("heading", { name: "Invitations", exact: true }),
  ).toBeVisible();
  const account = page.getByLabel("Staff account", { exact: true });
  await expect(account).toBeEnabled();
  const rows = page.locator(".invitation-row").filter({ hasText: "lucknow" });
  test.skip(
    (await rows.filter({ hasText: /Pending|Accepted/ }).count()) > 0,
    "Keep existing local invitations and memberships intact",
  );
  await account.fill("lucknow");
  const sent = page.waitForResponse(
    (r) =>
      r.url().endsWith("/v1/invitations") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Send invitation" }).click();
  expect((await sent).status()).toBe(201);
  const pending = rows.filter({ hasText: "Pending" });
  await expect(pending).toHaveCount(1);
  try {
    const recipient = await context.newPage();
    await recipient.goto(desk);
    await staffLogin(recipient, "lucknow");
    await recipient
      .getByRole("button", { name: "Invitations", exact: true })
      .click();
    const received = recipient
      .locator(".invitation-row")
      .filter({ hasText: "Indigo Grove Health" })
      .filter({ hasText: "Pending" });
    await expect(
      received.getByRole("button", { name: "Accept invitation" }),
    ).toBeVisible();
  } finally {
    await pending.getByRole("button", { name: "Revoke invitation" }).click();
    await expect(pending).toHaveCount(0);
    await expect(rows.first()).toContainText("Revoked");
  }
  expect(caseFetch).toBe(false);
});

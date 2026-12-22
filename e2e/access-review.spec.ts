import { expect, test } from "@playwright/test";
import { fork } from "node:child_process";
import { once } from "node:events";
import { TOTP } from "otpauth";
import { staffLogin } from "./staff";

test("review, retain and revoke an accepted grant while the coordinator is signed in", async ({
  page,
  context,
}) => {
  test.setTimeout(100000);
  const desk = "http://127.0.0.1:3001";
  const fixture = fork("test/browser-staff.ts", [], {
    cwd: "apps/api",
    execArgv: ["-r", "ts-node/register"],
  });
  const exited = once(fixture, "exit");
  try {
    const [{ account, password, secret }] = await Promise.race([
      once(fixture, "message"),
      exited.then(() => {
        throw Error("Fixture unavailable");
      }),
    ]);
    await page.goto(desk);
    await staffLogin(page, "delhi-admin");
    await page.getByText("Create a branch role", { exact: true }).click();
    const read = page.getByLabel("View care requests (required)");
    await expect(read).toBeChecked();
    await expect(read).toBeDisabled();
    const review = page.getByLabel("Review and change request status");
    await expect(review).not.toBeChecked();
    await review.check();
    await review.uncheck();
    const roleName = "Desk " + account;
    await page.getByLabel("Role name").fill(roleName);
    await page
      .getByLabel("Branch", { exact: true })
      .selectOption({ label: "Indigo Grove Hospital" });
    await page
      .getByRole("button", { name: "Create role", exact: true })
      .click();
    await expect(page.getByText(/Branch role created/)).toBeVisible();
    await page.getByLabel("Access on acceptance").selectOption({
      label: roleName + " · Indigo Grove Hospital · Read only",
    });
    await page.getByLabel("Staff account", { exact: true }).fill(account);
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(
      page.locator(".invitation-row").filter({ hasText: account }),
    ).toContainText("Pending");
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Retire selected role" }).click();
    await expect(page.getByText(/Role retired/)).toBeVisible();
    await expect(
      page.getByLabel("Access on acceptance").locator("option:checked"),
    ).toContainText("Role unavailable");
    const staff = await context.newPage();
    await staff.goto(desk);
    await staff.getByLabel("Account", { exact: true }).fill(account);
    await staff.getByLabel("Password", { exact: true }).fill(password);
    await staff
      .getByLabel("Authenticator code", { exact: true })
      .fill(new TOTP({ secret }).generate());
    await staff.getByRole("button", { name: "Enter staff workspace" }).click();
    await staff
      .getByRole("button", { name: "Invitations", exact: true })
      .click();
    await staff.getByRole("button", { name: "Accept invitation" }).click();
    const selector = staff.getByRole("combobox", {
      name: "Organization",
      exact: true,
    });
    await selector.selectOption({ label: "Indigo Grove Health" });
    await expect(selector.locator("option:checked")).toContainText(
      "Indigo Grove Health",
    );
    await page
      .getByRole("button", { name: "Access reviews", exact: true })
      .click();
    const row = page.locator(".access-review-row").filter({ hasText: account });
    const action = (name: string) =>
      row.getByRole("button", { name, exact: true });
    await expect(row).toContainText(roleName);
    await action("Retain access").click();
    await expect(
      page.getByText("Access retained.", { exact: true }),
    ).toBeVisible();
    await action("Revoke access").click();
    await action("Cancel").click();
    await expect(row).toContainText("Active");
    await action("Revoke access").click();
    await action("Confirm revocation").click();
    await expect(row).toContainText("Revoked");
    await expect(action("Retain access")).toHaveCount(0);
    await row.getByText("Access history", { exact: true }).click();
    const history = row.getByRole("list", { name: "Latest access events" });
    await expect(history.getByRole("listitem")).toHaveCount(4);
    await expect(history.getByRole("listitem").first()).toContainText(
      "Access revoked",
    );
    await staff.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(staff.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(staff.locator("tbody, .sidebar")).toHaveCount(0);
  } finally {
    if (fixture.connected) fixture.disconnect();
    expect((await exited)[0]).toBe(0);
  }
});

import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { TOTP } from "otpauth";
import { staffLogin } from "./staff";
test.use({ screenshot: "off", trace: "off", video: "off" });
test("invited staff pair and replace their authenticator before signing in", async ({
  page,
  context,
}) => {
  test.setTimeout(100000);
  const desk = "http://127.0.0.1:3001";
  await page.goto(desk);
  await staffLogin(page, "delhi-admin");
  const account = "new-" + randomUUID();
  await page.getByLabel("Staff account", { exact: true }).fill(account);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(
    page.locator(".invitation-row").filter({ hasText: account }),
  ).toContainText("Pending");
  const staff = await context.newPage();
  await staff.goto(desk);
  const field = (key: string) => staff.getByTestId("staff-" + key);
  const submit = () => field("submit").click();
  await field("enroll").click();
  await field("account").fill(account);
  await submit();
  const id = await field("challenge-id").innerText();
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid challenge");
  const { code } = JSON.parse(
    readFileSync(".local/otp/" + id + ".json", "utf8"),
  );
  await field("code").fill(code);
  async function pair() {
    const password = randomBytes(20).toString("hex");
    await field("password").fill(password);
    await submit();
    const otp = new TOTP({ secret: await field("setup-key").innerText() });
    await field("authenticator").fill(
      otp.generate({ timestamp: Date.now() - 30000 }),
    );
    await field("accept").check();
    await submit();
    await expect(field("backup-code")).toHaveCount(8);
    const backup = await field("backup-code").first().innerText();
    await field("saved").check();
    await submit();
    return { otp, password, backup };
  }
  const initial = await pair();
  await field("recover").click();
  await field("account").fill(account);
  await field("recovery-code").fill(initial.backup);
  const { otp, password } = await pair();
  await staff.getByLabel("Account", { exact: true }).fill(account);
  await staff.getByLabel("Password", { exact: true }).fill(password);
  await staff
    .getByLabel("Authenticator code", { exact: true })
    .fill(otp.generate());
  await staff.getByRole("button", { name: "Enter staff workspace" }).click();
  await expect(staff.locator(".sidebar")).toBeVisible();
  await page
    .getByRole("button", { name: "Access reviews", exact: true })
    .click();
  const row = page.locator(".access-review-row").filter({ hasText: account });
  await row.getByRole("button", { name: "Revoke access" }).click();
  await row.getByRole("button", { name: "Confirm revocation" }).click();
  await expect(row).toContainText("Revoked");
});

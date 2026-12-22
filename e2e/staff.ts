import { readFileSync } from "node:fs";
import { TOTP } from "otpauth";
import { expect, type Page } from "@playwright/test";
import { setTimeout as wait } from "node:timers/promises";

export async function staffLogin(
  page: Page,
  account:
    | "desk-observer"
    | "delhi"
    | "delhi-admin"
    | "lucknow"
    | "delhi-reviewer"
    | "regional"
    | "dubai",
) {
  if (new URL(page.url()).origin !== "http://127.0.0.1:3001")
    throw Error("Expected local staff site");
  const { password, secret } = JSON.parse(
    readFileSync(
      account === "desk-observer"
        ? ".local/demo-accounts.json"
        : account === "delhi-admin"
          ? ".local/admin.json"
          : ".local/staff.json",
      "utf8",
    ),
  )[account];
  for (let i = 0; i < 2; i++) {
    await page.getByLabel("Account", { exact: true }).fill(account);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page
      .getByLabel("Authenticator code", { exact: true })
      .fill(new TOTP({ secret }).generate());
    const pending = page.waitForResponse((r) =>
      r.url().endsWith("/v1/auth/login"),
    );
    await page.getByRole("button", { name: "Enter staff workspace" }).click();
    const response = await pending;
    // A preceding test or local sign-in may have used this fixture's current step.
    if (response.status() === 401 && !i) {
      await wait(30200 - (Date.now() % 30000));
      continue;
    }
    expect(response.status()).toBe(201);
    return;
  }
}

import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { TOTP } from "otpauth";
import { expect, test } from "@playwright/test";

test("individual My care sign-in clears private history after server revocation", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  if (new URL(page.url()).origin !== "http://127.0.0.1:3000")
    throw Error("Local marketplace required");
  await page.getByRole("button", { name: "My care", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const account = "patient-local";
  const { secret, password } = JSON.parse(
    readFileSync(".local/patient.json", "utf8"),
  )[account];
  let token = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    await dialog.getByLabel("Patient account", { exact: true }).fill(account);
    await dialog.getByLabel("Password", { exact: true }).fill(password);
    await dialog
      .getByLabel("Authenticator code")
      .fill(new TOTP({ secret }).generate());
    const pending = page.waitForResponse((r) =>
      r.url().endsWith("/v1/auth/patient"),
    );
    await dialog.getByRole("button", { name: "Sign in to My care" }).click();
    const response = await pending;
    if (response.status() === 401 && !attempt) {
      await pause(30200 - (Date.now() % 30000));
      continue;
    }
    expect(response.status()).toBe(201);
    token = (await response.json()).token;
    break;
  }
  await expect(
    dialog.getByRole("heading", { name: "Local patient", exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("Loading your requests…")).toHaveCount(0);
  page.once("dialog", (prompt) => prompt.dismiss());
  await dialog.getByRole("button", { name: "Sign out on all devices" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Local patient", exact: true }),
  ).toBeVisible();
  const revoked = await page.request.delete("/v1/auth/session", {
    headers: { Authorization: "Bearer " + token },
  });
  expect(revoked.status()).toBe(204);
  await dialog.getByRole("button", { name: "Refresh" }).click();
  await expect(dialog.getByRole("alert")).toContainText("session expired");
  await expect(dialog.locator(".case-card,.journey-header")).toHaveCount(0);
  await expect(dialog.getByLabel("Password", { exact: true })).toHaveValue("");
});

test("shared demo history is an explicit read-only patient view", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "My care", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "View shared demo history" })
    .click();
  await expect(
    dialog.getByText("Shared demo history · viewing only"),
  ).toBeVisible();
  await expect(dialog.getByText("Loading your requests…")).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Withdraw request" }),
  ).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Sign out on all devices" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Sign in to My care" }),
  ).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { staffLogin } from "./staff";

test("switching organizations replaces the case queue and clears the previous selection", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3001");
  await staffLogin(page, "regional");
  const select = page.getByRole("combobox", {
    name: "Organization",
    exact: true,
  });
  await expect(select.locator("option:checked")).toContainText(
    "Indigo Grove Health",
  );
  await expect(page.locator("tbody")).toContainText("Indigo Grove");
  await page.locator("tbody tr button").first().click();
  await expect(page.locator("#detail-heading")).toBeVisible();
  await select.selectOption({ label: "Asterwind Care" });
  await expect(page.locator("tbody")).toContainText("Asterwind Medical Centre");
  await expect(page.locator("tbody")).not.toContainText("Indigo Grove");
  await expect(page.locator("#detail-heading")).toHaveCount(0);
  await expect(select.locator("option:checked")).toContainText(
    "Asterwind Care",
  );
  page.once("dialog", (prompt) => prompt.dismiss());
  await page.getByRole("button", { name: "End all staff sessions" }).click();
  await expect(page.locator("tbody")).toContainText("Asterwind Medical Centre");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.locator("tbody")).toHaveCount(0);
});

test("server revocation clears staff queue, details and cached branding on refresh", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3001");
  const login = page.waitForResponse(
    (r) => r.url().endsWith("/v1/auth/login") && r.status() === 201,
    { timeout: 45000 },
  );
  await staffLogin(page, "dubai");
  await expect(page.locator("tbody")).toContainText("Palmglass Hospital");
  await page.locator("tbody tr button").first().click();
  await expect(page.locator("#detail-heading")).toBeVisible();
  const { token } = await (await login).json();
  const revoked = await page.request.delete(
    "http://127.0.0.1:3001/v1/auth/session",
    { headers: { Authorization: "Bearer " + token } },
  );
  expect(revoked.status()).toBe(204);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/session has expired/i)).toBeVisible();
  await expect(page.locator("tbody, #detail-heading, .sidebar")).toHaveCount(0);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});

test("observer can read the queue without status or team controls", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:3001");
  await staffLogin(page, "desk-observer");
  await expect(page.getByText("Case observer", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Access reviews" }),
  ).toHaveCount(0);
  await page.locator("tbody tr button").first().click();
  await expect(page.getByText(/Read-only access/)).toBeVisible();
  await expect(page.locator(".action-buttons button")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
});

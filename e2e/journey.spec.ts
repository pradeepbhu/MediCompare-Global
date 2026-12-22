import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { TOTP } from "otpauth";
import { staffLogin } from "./staff";
import { test, expect, type Page } from "@playwright/test";

async function searchDelhi(page: Page) {
  await page.goto("/");
  const origin = page.getByLabel("Where are you based?");
  await expect(
    origin.locator("option").filter({ hasText: "Delhi" }),
  ).toHaveCount(1);
  if (process.env.CAPTURE)
    await page.screenshot({
      path: ".local/home-" + page.viewportSize()?.width + ".png",
    });
  await page.getByRole("button", { name: "Find care near me" }).click();
  await origin.selectOption({
    label: await origin
      .locator("option")
      .filter({ hasText: "Delhi" })
      .innerText(),
  });
  await page
    .getByPlaceholder("Treatment, specialty, or provider")
    .fill("Cardiology");
  await page.getByRole("button", { name: "Search care" }).click();
  await expect(page.locator(".offer-card")).toHaveCount(2);
}

for (const width of [390, 1440]) {
  test("anonymous local comparison at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await searchDelhi(page);
    await page.locator(".compare-control").first().click();
    await page.locator(".compare-control").last().click();
    await page
      .locator(".compare-bar")
      .getByRole("button", { name: "Compare options" })
      .click();
    const panel = page.getByRole("dialog");
    await expect(panel).toContainText("Indigo Grove Hospital");
    await expect(panel).toContainText("Indigo Grove North");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}

test("direct request, provider review, patient withdrawal and loss of staff access", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  await searchDelhi(page);
  if (new URL(page.url()).origin !== "http://127.0.0.1:3000")
    throw Error("Local marketplace required");
  await page.locator(".compare-control").first().click();
  await page.locator(".compare-control").last().click();
  const comparison = new URL(page.url()).searchParams.get("compare");
  expect(comparison?.split(",")).toHaveLength(2);
  await page
    .getByRole("button", { name: "Request appointment" })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  const guestSubmit = dialog.getByRole("button", {
    name: "Sign in to send request",
  });
  await expect(guestSubmit).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await guestSubmit.click();
  await expect(
    dialog.getByRole("heading", { name: "Sign in securely" }),
  ).toBeVisible();
  const account = "patient-local";
  const { secret, password } = JSON.parse(
    readFileSync(".local/patient.json", "utf8"),
  )[account];
  let submitted = false;
  page.on("request", (request) => {
    if (request.url().endsWith("/v1/cases") && request.method() === "POST")
      submitted = true;
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    await dialog.getByLabel("Patient account", { exact: true }).fill(account);
    await dialog.getByLabel("Password", { exact: true }).fill(password);
    await dialog
      .getByLabel("Authenticator code")
      .fill(new TOTP({ secret }).generate());
    const pending = page.waitForResponse((r) =>
      r.url().endsWith("/v1/auth/patient"),
    );
    await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
    const response = await pending;
    if (response.status() === 401 && !attempt) {
      await pause(30200 - (Date.now() % 30000));
      continue;
    }
    expect(response.status()).toBe(201);
    break;
  }
  await expect(
    dialog.getByRole("heading", { name: "Request care directly" }),
  ).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toBeChecked();
  await expect(
    dialog.getByLabel("Your current city / origin").locator("option:checked"),
  ).toHaveText(/Delhi/);
  expect(new URL(page.url()).searchParams.get("compare")).toBe(comparison);
  expect(submitted).toBe(false);
  const submit = dialog.getByRole("button", { name: "Send direct request" });
  const created = page.waitForResponse(
    (r) => r.url().endsWith("/v1/cases") && r.request().method() === "POST",
  );
  await submit.click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  const row = dialog.locator(".case-card").first();
  await expect(row.locator(".status-requested")).toBeVisible();
  const desk = await context.newPage();
  await desk.goto("http://127.0.0.1:3001");
  await staffLogin(desk, "delhi");
  await desk
    .getByRole("button", {
      name: /View Cardiology consultation request from Delhi/,
    })
    .first()
    .click();
  await desk.getByRole("button", { name: "Start review" }).click();
  const changed = desk.waitForResponse(
    (r) =>
      r.url().endsWith("/v1/cases/" + id) && r.request().method() === "PATCH",
  );
  await desk.getByRole("button", { name: "Confirm status change" }).click();
  expect((await changed).status()).toBe(200);
  await dialog.getByRole("button", { name: "Refresh" }).click();
  await expect(row.locator(".status-reviewing")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Withdraw request" }).click();
  await expect(row.locator(".status-withdrawn")).toBeVisible();
  const refreshed = desk.waitForResponse((r) => r.url().endsWith("/v1/cases"));
  await desk.getByRole("button", { name: "Refresh" }).click();
  expect(
    (await (await refreshed).json()).items.map((c: { id: string }) => c.id),
  ).not.toContain(id);
});

test("budget covers transport and contingency without treating an unknown cost as zero", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".offer-card").first()).toBeVisible();
  await page.getByRole("button", { name: "Estimate my budget" }).click();
  const dialog = page.getByRole("dialog");
  const treatment = dialog.getByRole("combobox");
  await treatment.selectOption({
    label: "Cardiology consultation · Indigo Grove Hospital",
  });
  await dialog.getByRole("button", { name: "Total journey" }).click();
  await dialog.getByLabel(/Local transport/).fill("100");
  await expect(dialog.locator(".budget-total strong")).toHaveText(/1,100/);
  await treatment.selectOption({ label: "Eye exam · Indigo Grove North" });
  await expect(dialog.locator(".budget-total strong")).toHaveText("Unknown");
});

test("medical travel includes domestic intercity surgery requests", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Medical travel" }).click();
  const origin = page.getByLabel("Where are you based?");
  const destination = page.getByLabel("Treatment destination");
  await origin.selectOption({ label: "Azamgarh, Uttar Pradesh, India" });
  await destination.selectOption({ label: "Lucknow, Uttar Pradesh, India" });
  await page
    .getByPlaceholder("Treatment, specialty, or provider")
    .fill("Knee replacement");
  await page.getByRole("button", { name: "Search care" }).click();
  await expect(page.locator(".offer-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Request quote" }).click();
  await expect(page.getByRole("dialog")).toContainText("Intercity care");
});

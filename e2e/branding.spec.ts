import { staffLogin } from "./staff";
import { test, expect } from "@playwright/test";

test("Delhi editor previews a revision, independent reviewer publishes without reading cases", async ({
  page,
  context,
}) => {
  const url = "http://127.0.0.1:3001";
  await page.goto(url);
  const loaded = page.waitForResponse((r) => r.url().endsWith("/v1/config"));
  await staffLogin(page, "delhi");
  const original = await (await loaded).json();
  test.skip(
    original.history.length > 0 && original.history[0].state !== "published",
    "Leave pending human drafts alone",
  );
  await page.getByRole("button", { name: "Brand settings" }).click();
  await page
    .getByLabel("Brand name", { exact: true })
    .fill("Synthetic preview");
  await expect(page.getByTestId("brand-preview")).toHaveText(
    "Synthetic preview",
  );
  await expect(page.getByTestId("active-brand")).toHaveText(original.brand);
  // Republish the existing name to preserve the user's active synthetic brand.
  await page.getByLabel("Brand name", { exact: true }).fill(original.brand);
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/v1/config") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save draft" }).click();
  const revision = (await (await saved).json()).history[0];
  expect(revision.state).toBe("draft");
  const reviewer = await context.newPage();
  let queriedCases = false;
  reviewer.on("request", (r) => {
    if (r.url().includes("/v1/cases")) queriedCases = true;
  });
  await reviewer.goto(url);
  await staffLogin(reviewer, "delhi-reviewer");
  await reviewer
    .getByRole("button", {
      name: "Approve version " + revision.version,
      exact: true,
    })
    .click();
  await reviewer
    .getByRole("button", {
      name: "Publish version " + revision.version,
      exact: true,
    })
    .click();
  await expect(
    reviewer.locator(".config-history tbody tr").first(),
  ).toContainText("Published");
  await expect(reviewer.getByTestId("active-brand")).toHaveText(original.brand);
  expect(queriedCases).toBe(false);
});

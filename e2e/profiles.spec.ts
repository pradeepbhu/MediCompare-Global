import { expect, test } from "@playwright/test";

test("guests compare public provider profiles and open a listed service", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /^View provider profile for/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  const profiles = dialog.getByRole("region");
  await expect(profiles).toHaveCount(1);
  await dialog
    .getByLabel("Compare with another provider")
    .selectOption({ index: 1 });
  await expect(profiles).toHaveCount(2);
  await profiles.last().getByRole("button").first().click();
  await expect(
    page.getByRole("heading", { name: "Care offering details" }),
  ).toBeVisible();
});

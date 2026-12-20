import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const [name, url] of [
  ["marketplace", "http://127.0.0.1:3000"],
  ["staff", "http://127.0.0.1:3001"],
]) {
  test(
    name + " landing page automated accessibility checks",
    async ({ page }) => {
      await page.goto(url);
      if (name === "marketplace")
        await expect(page.locator(".offer-card").first()).toBeVisible();
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      const summary = violations.map((v) => ({
        rule: v.id,
        example: v.nodes[0].target,
        issue: v.nodes[0].failureSummary,
      }));
      expect(summary).toEqual([]);
    },
  );
}

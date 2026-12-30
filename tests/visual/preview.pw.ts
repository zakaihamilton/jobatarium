import { expect, test } from "@playwright/test";
import path from "node:path";

for (const screen of ["overview", "jobs", "detail", "workers"]) {
  test(`UI Preview ${screen}`, async ({ page }, testInfo) => {
    await page.goto(`/ui-preview?screen=${screen}`);
    await expect(page.locator(`main[data-preview-screen="${screen}"]`)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      testInfo.project.use.colorScheme ?? "light",
    );
    await page.evaluate(() => document.fonts.ready);
    if (screen === "workers") {
      await expect(page.getByRole("heading", { name: "Registered workers" })).toBeVisible();
    }
    await expect(page).toHaveScreenshot(`${screen}.png`, {
      animations: "disabled",
      fullPage: true,
      stylePath: path.join(import.meta.dirname, "screenshots.css"),
    });
  });
}

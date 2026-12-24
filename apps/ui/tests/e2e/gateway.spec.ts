// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "./fixtures";

test("the gateway page shows the caller's chain and cache", async ({ page }) => {
  await page.goto("/gateway");
  await expect(page.getByRole("heading", { name: "Backup model order" })).toBeVisible();
  await expect(page.getByText("Order", { exact: true })).toBeVisible();
  await expect(page.getByText("Free models", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved answers")).toBeVisible();
});

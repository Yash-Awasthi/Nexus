// SPDX-License-Identifier: Apache-2.0
import { expect, signIn, signInPage, test } from "./fixtures";

test("the gateway page shows the caller's chain and cache", async ({ page }) => {
  await page.goto("/gateway");
  await expect(page.getByRole("heading", { name: "Backup model order" })).toBeVisible();
  await expect(page.getByText("Order", { exact: true })).toBeVisible();
  await expect(page.getByText("Free models", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved answers")).toBeVisible();
});

test("a user who is not an admin opens the model order, but no admin page", async ({
  page,
  request,
}) => {
  // The page fixture has already made an account, and only the first one is an admin.
  await signInPage(page, await signIn(request, "not-an-admin@example.com"));
  await page.goto("/gateway");
  await expect(page.getByText("Order", { exact: true })).toBeVisible();
  await page.goto("/admin/users");
  await expect(page.getByText("Only admins can see this page")).toBeVisible();
});

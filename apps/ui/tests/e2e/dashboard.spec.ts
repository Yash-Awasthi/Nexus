// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "./fixtures";

test("home lists your companies and what waits on you", async ({ page, api }) => {
  const name = `Dash Co ${Date.now()}`;
  const cid = (
    await api.post<{ id: string }>("/api/org/companies", { name, requireHireApproval: true })
  ).id;
  await api.post(`/api/org/companies/${cid}/agents`, { name: "Newbie" });
  await page.goto("/dashboard");
  // The company is listed, and "Needs you" links to its inbox.
  await page.getByRole("link", { name: name, exact: true }).waitFor();
  const company = page
    .getByRole("link", { name: new RegExp(name) })
    .filter({ hasText: "1 to approve" });
  await company.click();
  await page.getByTestId("approval-card").filter({ hasText: "Hire Newbie" }).waitFor();
});

test("the menu keeps the rest under More, and a keyboard can skip it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dashboard");
  const menu = page.locator("[data-slot=sidebar]");
  await expect(menu.getByRole("link", { name: "AI teams" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Workflows" })).toHaveCount(0);
  await menu.getByRole("button", { name: "More" }).click();
  await menu.getByRole("link", { name: "Workflows" }).click();
  await expect(page).toHaveURL(/\/workflows/);
  // On a page More holds, the list opens by itself.
  await page.reload();
  await expect(menu.getByRole("link", { name: "Workflows" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.goto("/dashboard");
  await page.getByLabel("Your question").waitFor();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Your question")).toBeFocused();
});

test("the four settings pages share one row of tabs", async ({ page }) => {
  await page.goto("/settings");
  const tabs = page.getByRole("navigation", { name: "Settings" });
  for (const [name, path] of [
    ["Models & keys", "/provider-keys"],
    ["Connected tools", "/mcp-servers"],
    ["API tokens", "/api-tokens"],
    ["Preferences", "/settings"],
  ] as const) {
    await tabs.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tabs.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
});

test("a question asked on Home is sent, not only copied to Chat", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByLabel("Your question").fill("Is this handed over?");
  await page.getByRole("button", { name: "Ask" }).click();
  // The question opens the chat route; assert on the destination, not the 5 s default after a click.
  await page.waitForURL(/\/chat\/./);
  await expect(page.getByLabel("Message the council")).toHaveValue("");
  await expect(
    page.getByText("Is this handed over?").filter({ visible: true }).first(),
  ).toBeVisible();
});

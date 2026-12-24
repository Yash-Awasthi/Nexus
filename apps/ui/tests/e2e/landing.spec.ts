// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "@playwright/test";

test("the home page says what Nexus does, without errors, and fits every width", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  for (const width of [375, 1000, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Ask several AI models one question",
      { timeout: 30_000 },
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  // A browser without WebGL keeps the plain page, so the scene is only required where it can run.
  const webgl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  await expect(page.locator("canvas")).toHaveCount(webgl ? 1 : 0, { timeout: 15_000 });
  expect(problems).toEqual([]);
});

test("the example switches question", async ({ page }) => {
  await page.goto("/");
  const example = page.locator("#example");
  await expect(example.getByText(/^Not yet\. Use a managed platform/)).toBeVisible();
  await example.getByRole("button", { name: "Rewrite in Rust?" }).click();
  await expect(example.getByText(/^No\. Measure it and add tests first/)).toBeVisible();
  await expect(example.getByText(/^Not yet\./)).toHaveCount(0);
});

test("the main button leads to sign-up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Create a free account" }).first().click();
  await expect(page).toHaveURL(/\/register/);
});

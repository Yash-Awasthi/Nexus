// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "./fixtures";

const PAIRS = [
  ["--primary-foreground", "--primary"],
  ["--primary", "--background"],
  ["--primary", "--accent"],
  ["--accent-foreground", "--accent"],
] as const;

test("theme choices apply at once, survive a reload and follow the device when asked", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  const html = page.locator("html");
  // Nothing chosen yet: the device decides.
  await expect(page.getByRole("radio", { name: "Same as device" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Blue" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveClass(/dark/);

  await page.getByText("Light", { exact: true }).click();
  for (const [name, id] of [
    ["Black and white", "mono"],
    ["Orange", "orange"],
    ["Blue", "blue"],
    ["Pink", "pink"],
  ] as const) {
    await page.getByText(name, { exact: true }).click();
    await expect(html).toHaveAttribute("data-accent", id);
  }
  await expect(html).not.toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-accent", "pink");
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
  await expect(html).toHaveAttribute("data-accent", "pink");
  await expect(page.getByRole("radio", { name: "Pink" })).toBeChecked();

  await page.getByText("Same as device", { exact: true }).click();
  await expect(html).toHaveClass(/dark/);
  await page.reload();
  await expect(html).toHaveClass(/dark/);
});

test("every accent is readable in light and dark", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Blue" }).waitFor();
  const low = await page.evaluate((pairs) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const root = document.documentElement;
    const luminance = (name: string) => {
      ctx.fillStyle = getComputedStyle(root).getPropertyValue(name);
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const found: string[] = [];
    const colours = new Set<string>();
    const accents = [...document.querySelectorAll<HTMLElement>("main [data-accent]")];
    for (const dark of [false, true])
      for (const accent of accents.map((el) => el.dataset["accent"]!)) {
        root.classList.toggle("dark", dark);
        root.dataset["accent"] = accent;
        colours.add(getComputedStyle(root).getPropertyValue("--primary"));
        for (const [text, surface] of pairs) {
          const [a, b] = [luminance(text), luminance(surface)];
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 4.5)
            found.push(`${accent} ${dark ? "dark" : "light"} ${text} on ${surface}: ${ratio}`);
        }
      }
    return { found, colours: colours.size };
  }, PAIRS);
  expect(low.found).toEqual([]);
  expect(low.colours).toBe(8);
});

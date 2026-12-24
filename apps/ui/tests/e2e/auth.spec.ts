// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "@playwright/test";

import { signIn } from "./fixtures";

test("a browser session keeps no token in storage and survives a reload on its cookie", async ({
  page,
  request,
}) => {
  const email = "e2e-cookie@example.com";
  await signIn(request, email);
  await page.addInitScript(() => localStorage.setItem("nexus_setup_done", "1"));

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("E2e-test-pass!1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));

  const stored = await page.evaluate(() => Object.keys(localStorage));
  expect(stored).not.toContain("nexus_token");
  expect(stored).not.toContain("nexus_refresh_token");
  const cookie = (await page.context().cookies()).find((c) => c.name === "nexus_refresh");
  expect(cookie?.httpOnly).toBe(true);

  await page.reload();
  // The notification stream stays open, so the network never goes idle.
  await page.getByRole("heading", { level: 1, name: "What do you want to ask?" }).waitFor();
  expect(new URL(page.url()).pathname).not.toBe("/login");
  const me = await page.evaluate(async () => (await fetch("/api/v1/auth/me")).status);
  expect(me).toBe(200);
});

test("a visitor sent to sign in lands on the page they asked for", async ({ page, request }) => {
  const email = "e2e-next@example.com";
  await signIn(request, email);
  await page.addInitScript(() => localStorage.setItem("nexus_setup_done", "1"));

  await page.goto("/org?tab=tasks");
  await page.waitForURL(/\/login\?next=/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("E2e-test-pass!1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/org\?tab=tasks/);
});

test("a new account adds a key on one page, and an empty or short key is explained", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Email").fill("e2e-first-run@example.com");
  await page.getByLabel("Password", { exact: true }).fill("E2e-test-pass!1");
  await page.getByLabel("Confirm password").fill("E2e-test-pass!1");
  await page.getByRole("button", { name: "Create account" }).click();

  await page.getByRole("heading", { name: "Add an API key" }).waitFor();
  await page.getByRole("button", { name: "Save key and continue" }).click();
  await expect(page.getByRole("alert")).toContainText("too short");
  await page.getByRole("radio", { name: "Mistral" }).click();
  await page.getByLabel("Mistral API key").fill("not-a-real-key-0123");
  await page.getByRole("button", { name: "Save key and continue" }).click();
  await page.waitForURL(/\/dashboard/);

  // A question typed on Home is sent, not only copied to Chat, and once only.
  await page.getByLabel("Your question").fill("Ship on Friday?");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/chat\/./);
  await expect(page.getByLabel("Message the council")).toHaveValue("");
  await page.reload();
  await page.waitForURL(/\/chat\/./);
  const threads = await page.evaluate(async () => (await fetch("/api/threads")).json());
  expect((threads as { threads: unknown[] }).threads).toHaveLength(1);
});

test("a provider sign-in that lands with only the refresh cookie opens the app signed in", async ({
  page,
}) => {
  const email = "e2e-provider@example.com";
  // page.request shares the browser's cookie jar, so this leaves just the httpOnly cookie behind.
  await signIn(page.request, email);
  await page.addInitScript(() => localStorage.setItem("nexus_setup_done", "1"));

  await page.goto("/login?signed_in=1");
  await page.getByRole("heading", { level: 1, name: "What do you want to ask?" }).waitFor();
  expect(new URL(page.url()).pathname).not.toBe("/login");
  expect(page.url()).not.toContain("Token");
});

test("a refused provider sign-in comes back to the sign-in page with the reason", async ({
  page,
}) => {
  await page.goto("/login?error=access_denied");
  await expect(page.getByText("Sign-in was cancelled.")).toBeVisible();
});

test("signing out from the account menu lands on the sign-in page and stays signed out", async ({
  page,
  request,
}) => {
  const email = "e2e-menu-signout@example.com";
  await signIn(request, email);
  await page.addInitScript(() => localStorage.setItem("nexus_setup_done", "1"));

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("E2e-test-pass!1");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));

  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await page.getByRole("button", { name: new RegExp(email) }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/login"));

  await page.reload();
  await page.getByLabel("Email").waitFor();
  expect(new URL(page.url()).pathname).toBe("/login");
});

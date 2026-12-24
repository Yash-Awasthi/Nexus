// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "./fixtures";

test("a workflow is created on the server and can be deleted from the list", async ({ page }) => {
  const name = `Throwaway ${Date.now()}`;
  await page.goto("/workflows");
  await page.getByRole("button", { name: "New workflow" }).first().click();
  await page.getByRole("dialog").getByLabel("Name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Create workflow" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: `Delete ${name}` })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Workflows" })).toBeVisible();
  await expect(page.getByRole("button", { name: `Delete ${name}` })).toHaveCount(0);
});

test("an AI team step gives its data to the chosen agent as a task", async ({ page, api }) => {
  const company = `WF Co ${Date.now()}`;
  const cid = (await api.post<{ id: string }>("/api/org/companies", { name: company })).id;
  await api.post(`/api/org/companies/${cid}/agents`, {
    name: "Analyst",
    heartbeat: { wakeOnAssign: false },
  });
  await page.goto("/workflows");
  await page.getByRole("button", { name: "New Workflow" }).first().click();
  await page.locator("#wf-name").fill(`Hand off ${Date.now()}`);
  await page.getByRole("button", { name: "Create Workflow" }).click();
  await page.getByRole("button", { name: /AI team task/ }).click();
  await page.locator("#wf-org-company").selectOption({ label: company });
  await page.locator("#wf-org-agent").selectOption({ label: "Analyst" });
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByText(/"identifier": "WC\d*-1"/).waitFor();
  const tasks = await api.get<{ tasks: { title: string; assigneeAgentId: string | null }[] }>(
    `/api/org/companies/${cid}/tasks`,
  );
  expect(tasks.tasks).toHaveLength(1);
  expect(tasks.tasks[0]!.title).toBe("AI team task");
});

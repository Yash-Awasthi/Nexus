// SPDX-License-Identifier: Apache-2.0
import { expect, test } from "./fixtures";

test("the list finds a past question by what was said in it", async ({ page, api }) => {
  const tag = Date.now();
  const id = crypto.randomUUID();
  await api.post("/api/threads", { id, title: "Untitled" });
  await api.post(`/api/threads/${id}/messages`, {
    messages: [
      {
        id: `m-${tag}`,
        role: "user",
        content: `Should the launch wait for the quokka${tag} audit?`,
      },
    ],
  });

  await page.goto("/chat");
  await page.getByRole("button", { name: "Past questions" }).click();
  const box = page.getByLabel("Search past questions").last();
  await box.fill(`quokka${tag}`);

  const hit = page.getByRole("button").filter({ hasText: `quokka${tag} audit` });
  await expect(hit.last()).toBeVisible();

  await page
    .getByRole("button", { name: /^Delete / })
    .last()
    .click({ force: true });
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(hit).toHaveCount(0);

  await page.getByRole("button", { name: "Past questions" }).click();
  await box.fill(`quokka${tag}`);
  await expect(page.getByText("Nothing matches.").last()).toBeVisible();
  await box.fill(`nothing-${tag}-matches`);
  await expect(page.getByText("Nothing matches.").last()).toBeVisible();
});

test("an answer still being written when the page opens arrives by itself", async ({
  page,
  api,
}) => {
  const id = crypto.randomUUID();
  await api.post("/api/threads", { id, title: "Move the date?" });
  const question = { id: "a_u", role: "user", member: null, content: "Move the date?", round: 1 };
  let reads = 0;
  await page.route(`**/api/threads/${id}/messages`, (route) => {
    const finished = ++reads > 4;
    return route.fulfill({
      json: {
        threadId: id,
        answering: !finished,
        messages: finished
          ? [
              question,
              { id: "a_One", role: "opinion", member: "One", content: "Wait a week.", round: 1 },
              { id: "a_v", role: "verdict", member: null, content: "Move it once.", round: 1 },
            ]
          : [question],
      },
    });
  });
  await page.goto(`/chat/${id}`);
  await expect(page.getByRole("heading", { level: 2, name: "Move the date?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByText("Move it once.")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeVisible();
});

test("a question is deleted only after asking, and one with no answer can be asked again", async ({
  page,
  api,
}) => {
  const id = crypto.randomUUID();
  const title = `Cut off ${id.slice(0, 8)}`;
  await api.post("/api/threads", { id, title });
  await api.post(`/api/threads/${id}/messages`, {
    messages: [{ id: "b_u", role: "user", content: title, round: 1 }],
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/chat/${id}`);
  await expect(page.getByRole("button", { name: "Ask again" })).toBeVisible();

  const remove = page.getByRole("button", { name: `Delete ${title}` });
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeAttached();
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(remove).toHaveCount(0);
  await expect(page).toHaveURL(/\/chat$/);
});

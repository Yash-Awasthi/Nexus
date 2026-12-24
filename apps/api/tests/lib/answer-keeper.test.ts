// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vite-plus/test";

import { isAnswering, keepAnswer } from "../../src/lib/answer-keeper.ts";
import { appendMessages, createThread, listMessages } from "../../src/lib/threads-store.ts";

const say = (label: string, text: string) => ({ type: "opinion", label, text });

describe("keepAnswer", () => {
  it("stores what was streamed under the ids the page uses", async () => {
    const { id } = await createThread("u1", { title: "Q" });
    const kept = keepAnswer("u1", id, "a1", 1);
    expect(isAnswering("u1", id)).toBe(true);
    expect(isAnswering("u2", id)).toBe(false);
    for (const ev of [
      say("One", "Wait "),
      say("One", "a week."),
      { type: "verdict", text: "Wait." },
    ])
      kept.note(ev);
    await kept.finish();
    expect(isAnswering("u1", id)).toBe(false);
    expect((await listMessages("u1", id)).map((m) => [m.id, m.role, m.content])).toEqual([
      ["a1_One", "opinion", "Wait a week."],
      ["a1_v", "verdict", "Wait."],
    ]);
  });

  it("leaves a stopped answer as the page saved it", async () => {
    const { id } = await createThread("u1", { title: "Q" });
    const kept = keepAnswer("u1", id, "a2", 1);
    kept.note(say("One", "A long answer"));
    const at = new Date().toISOString();
    await appendMessages("u1", id, [
      { id: "a2_One", role: "opinion", member: "One", content: "A long", round: 1, createdAt: at },
      { id: "a2_stop", role: "system", member: null, content: "stopped", round: 1, createdAt: at },
    ]);
    await kept.finish();
    expect((await listMessages("u1", id)).map((m) => m.content)).toEqual(["A long", "stopped"]);
  });

  it("writes nothing into a thread the caller does not own", async () => {
    const { id } = await createThread("u1", { title: "Q" });
    const kept = keepAnswer("u2", id, "a3", 1);
    kept.note(say("One", "Hello"));
    await kept.finish();
    expect(await listMessages("u1", id)).toEqual([]);
    expect(await listMessages("u2", id)).toEqual([]);
  });
});

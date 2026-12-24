// SPDX-License-Identifier: Apache-2.0
/**
 * Stores a streamed answer on the server, so closing or reloading the page that asked does not lose
 * it. Messages use the ids the page itself uses (`<answerId>_v`, `<answerId>_<label>`), so when both
 * save the same answer the store holds it once.
 */
import { appendMessages, getThread, listMessages, type ThreadMessage } from "./threads-store.ts";

/** Threads with an answer being written now, by owner and thread. */
const writing = new Map<string, number>();
const keyOf = (userId: string | undefined, threadId: string) => `${userId ?? ""}\n${threadId}`;

export const isAnswering = (userId: string | undefined, threadId: string): boolean =>
  writing.has(keyOf(userId, threadId));

interface StreamEvent {
  type?: string;
  label?: string;
  text?: string;
  archetype?: string;
}

/** Watches one answer's events; `finish` stores what was said unless the user pressed Stop. */
export function keepAnswer(
  userId: string | undefined,
  threadId: string,
  answerId: string,
  round: number,
): { note: (ev: unknown) => void; finish: () => Promise<void> } {
  const key = keyOf(userId, threadId);
  writing.set(key, (writing.get(key) ?? 0) + 1);
  const opinions = new Map<string, { content: string; archetype?: string }>();
  let verdict = "";
  return {
    note(raw) {
      const ev = raw as StreamEvent;
      if (ev.type === "verdict") verdict += ev.text ?? "";
      if (ev.type !== "opinion" || !ev.label) return;
      const said = opinions.get(ev.label) ?? { content: "" };
      said.content += ev.text ?? "";
      if (ev.archetype) said.archetype = ev.archetype;
      opinions.set(ev.label, said);
    },
    async finish() {
      try {
        if (!(await getThread(userId, threadId))) return;
        const stored = await listMessages(userId, threadId);
        if (stored.some((m) => m.id === `${answerId}_stop`)) return;
        const createdAt = new Date().toISOString();
        const messages: ThreadMessage[] = [...opinions].map(([label, said]) => ({
          id: `${answerId}_${label}`,
          role: "opinion",
          member: label,
          ...(said.archetype ? { archetype: said.archetype } : {}),
          content: said.content.slice(0, 200_000),
          round,
          createdAt,
        }));
        if (verdict)
          messages.push({
            id: `${answerId}_v`,
            role: "verdict",
            member: null,
            content: verdict.slice(0, 200_000),
            round,
            createdAt,
          });
        await appendMessages(
          userId,
          threadId,
          messages.filter((m) => m.content),
        );
      } finally {
        const left = (writing.get(key) ?? 1) - 1;
        if (left > 0) writing.set(key, left);
        else writing.delete(key);
      }
    },
  };
}

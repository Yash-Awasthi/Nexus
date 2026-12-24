// SPDX-License-Identifier: Apache-2.0
/**
 * Deliberation bridge — two paths, chosen by capability.
 *
 * A host that declares it runs deliberations, stores threads or keeps memory
 * gets those calls; anything else takes the web path, which POSTs to
 * /api/chat/stream (SSE) and fires events on a local EventTarget. Nothing here
 * asks which host it is running in — see lib/host.ts.
 */

import { extractChannelRefs } from "@nexus/stream-recovery";

import { hostCan, hostInvoke, hostOn } from "~/lib/host";

export interface MoleculeOpinion {
  provider: string;
  label: string;
  text: string;
  summary: string;
  round: number;
  /** archetype name — present in council stream responses */
  archetype?: string;
  /** display name for the council member */
  name?: string;
  /** confidence score [0-1] */
  confidence?: number;
  /** which key source backed this member's stream: user | oauth | env | local | none */
  keySource?: "user" | "oauth" | "env" | "local" | "none";
  /** 0-based debate round this chunk belongs to (round >= 1 = refinement after seeing others) */
  debateRound?: number;
  /** true when this opinion is a member failure, not model output */
  isError?: boolean;
}

/**
 * A member failure emitted as an opinion event (older servers may send the
 * bracketed "[Label error: ...]" text without isError). Opinions must render
 * as opinions; failures must render as failures — otherwise raw provider JSON
 * pollutes the transcript and reads like a member's answer.
 *
 * Round boundaries are baked into the stream text (the server announces each
 * debate round inside the member's own text), so a failure wrapper in any
 * round sits at the start of its own segment — judge the last segment.
 */
export function isErrorOpinion(opinion: Pick<MoleculeOpinion, "text" | "isError">): boolean {
  if (opinion.isError) return true;
  const text = opinion.text ?? "";
  const lastSegment = text.split(/――― round \d+ \(sees other members' answers\) ―――/).pop() ?? text;
  return /^\[[^\]]{1,64} error: /.test(lastSegment);
}

interface MoleculeVerdict {
  text: string;
  summary: string;
  round: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Shared event bus for web path
const _bus = typeof EventTarget !== "undefined" ? new EventTarget() : null;

// In-flight stream abort handle so STOP can actually stop the stream.
let _abort: AbortController | null = null;

/** Abort the in-flight deliberation stream (web path). */
export function stopDeliberation(): void {
  _abort?.abort();
}

function busDispatch(type: string, detail: unknown) {
  _bus?.dispatchEvent(new CustomEvent(type, { detail }));
}

function busOn<T>(type: string, cb: (d: T) => void): () => void {
  if (!_bus) return () => {};
  const handler = (e: Event) => cb((e as CustomEvent<T>).detail);
  _bus.addEventListener(type, handler);
  return () => _bus.removeEventListener(type, handler);
}

// ── Core deliberation ─────────────────────────────────────────────────────────

/**
 * The user-facing reason a chat-stream POST failed. A 429 is a throttle, not a
 * broken turn, so it names the Retry-After wait instead of the HTTP status.
 */
export function streamErrorMessage(status: number, retryAfter: string | null, body = ""): string {
  if (status === 429) {
    const seconds = Math.ceil(Number(retryAfter));
    return Number.isFinite(seconds) && seconds > 0
      ? `Too many questions at once. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
      : "Too many questions at once. Try again in a moment.";
  }
  let detail = "";
  try {
    const parsed = JSON.parse(body) as { message?: string; error?: string };
    detail = parsed.message ?? parsed.error ?? "";
  } catch {
    detail = body.trim().slice(0, 200);
  }
  if (detail) return `${detail} (${status})`;
  return `The server could not answer (${status}). Try again in a moment.`;
}

export async function deliberate(args: {
  threadId: string;
  message: string;
  round: number;
  memberOptions?: Record<string, { deepThinking?: boolean; webSearch?: boolean }>;
  /** System-prompt text every member follows this round (active STM modules). */
  preamble?: string;
  /** @-mentioned files, symbols and pages; the server reads them into context. */
  mentions?: { type: string; value: string }[];
  /** A council template id: member roles and the chair's brief. */
  templateId?: string;
  /** The exchange's id, so the server can store the answer if this page goes away. */
  answerId?: string;
}): Promise<void> {
  if (hostCan("deliberate")) return hostInvoke("deliberate", "deliberate", args);

  // Web path — load council config from localStorage
  const { loadCouncilMembers } = await import("~/lib/council");
  const council = loadCouncilMembers();

  // The server resolves each member's key (saved key, linked account or server
  // env key) and drops members it cannot back.
  const members = council
    .filter((m) => m.enabled && m.provider && m.model)
    .map((m) => ({
      label: m.label,
      provider: m.provider,
      model: m.model,
      ...(m.archetypeId ? { archetypeId: m.archetypeId } : {}),
    }));

  if (members.length === 0) {
    throw new Error("No model is switched on. Choose Change models and switch on at least one.");
  }

  // Honor the server-persisted "Enable Debate Round" preference (Settings →
  // Council Behaviour). Off ⇒ one-shot parallel answers; on ⇒ members see
  // each other's answers and refine.
  let rounds = 2;
  try {
    const prefs = await fetch("/api/settings/preferences", {
      signal: AbortSignal.timeout(3000),
    });
    if (prefs.ok) {
      const p = (await prefs.json()) as { debateRound?: boolean };
      if (p.debateRound === false) rounds = 1;
    }
  } catch {
    // default to debate on
  }

  busDispatch("deliberation:started", {});

  const abort = new AbortController();
  _abort = abort;
  try {
    const res = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: args.message,
        members,
        round: args.round,
        // Real debate: members answer independently (round 0), then see each
        // other's answers and refine (round 1) — unless the user disabled
        // "Enable Debate Round" in Settings.
        rounds,
        threadId: args.threadId,
        ...(args.preamble ? { preamble: args.preamble } : {}),
        ...(args.mentions?.length ? { mentions: args.mentions } : {}),
        ...(args.templateId ? { templateId: args.templateId } : {}),
        ...(args.answerId ? { answerId: args.answerId } : {}),
        live: true,
      }),
      signal: abort.signal,
    });

    if (!res.ok || !res.body) {
      const detail = res.ok ? "" : await res.text().catch(() => "");
      throw new Error(streamErrorMessage(res.status, res.headers.get("retry-after"), detail));
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        let ev: { type?: string; message?: string; round?: number };
        try {
          ev = JSON.parse(line.slice(6)) as typeof ev;
        } catch {
          continue; // malformed SSE line
        }
        if (ev.type === "error") throw new Error(ev.message ?? "Stream error");
        if (ev.type === "opinion") {
          busDispatch("deliberation:opinion", ev as MoleculeOpinion);
        } else if (ev.type === "verdict") {
          busDispatch("deliberation:verdict", ev as MoleculeVerdict);
        } else if (ev.type === "live") {
          const ref = extractChannelRefs(ev).find(([, r]) => r.direction === "read")?.[1];
          if (ref)
            busDispatch("deliberation:live", {
              url: `/live/${ref.channel_id}?key=${encodeURIComponent(ref.access_key)}`,
            });
        } else if (ev.type === "notice") {
          busDispatch("deliberation:notice", { message: ev.message ?? "" });
        } else if (ev.type === "done") {
          busDispatch("deliberation:done", { round: ev.round ?? args.round });
        }
      }
    }

    // Guarantee done fires even if backend omitted it
    busDispatch("deliberation:done", { round: args.round });
  } catch (err) {
    // User pressed STOP — not an error. No done event: the UI already
    // marked the group done and re-enabled sending.
    if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
  } finally {
    if (_abort === abort) _abort = null;
  }
}

// ── Event subscriptions ───────────────────────────────────────────────────────

export function onOpinion(cb: (data: MoleculeOpinion) => void): () => void {
  if (hostCan("deliberate")) return hostOn("deliberation:opinion", cb as (d: unknown) => void);
  return busOn("deliberation:opinion", cb);
}

export function onVerdict(cb: (data: MoleculeVerdict) => void): () => void {
  if (hostCan("deliberate")) return hostOn("deliberation:verdict", cb as (d: unknown) => void);
  return busOn("deliberation:verdict", cb);
}

/** Server notes about the message itself (e.g. personal details found). */
export function onNotice(cb: (data: { message: string }) => void): () => void {
  return busOn("deliberation:notice", cb);
}

/** A watch link for the deliberation in flight (web path only). */
export function onLive(cb: (data: { url: string }) => void): () => void {
  return busOn("deliberation:live", cb);
}

export function onDone(cb: (data: { round: number }) => void): () => void {
  if (hostCan("deliberate")) return hostOn("deliberation:done", cb as (d: unknown) => void);
  return busOn("deliberation:done", cb);
}

// ── Thread management (API-backed in web mode; localStorage fallback) ──────────
// The API (/api/threads*) is the single source of truth for the dashboard's
// "Recent Deliberations", the chat sidebar, and message history. localStorage
// remains as an offline/dev fallback so the chat keeps working when the API
// is unreachable — API reads win whenever they succeed.

const THREADS_KEY = "nexus_threads";
const MSGS_PREFIX = "nexus_messages_";

export interface StoredThread {
  id: string;
  title: string;
  updated_at: number;
  mode?: string;
}

interface StoredGroup {
  id: string;
  round: number;
  prompt: string;
  opinions: Record<string, string>;
  archetypes?: Record<string, string>;
  verdict: string;
  error: string;
  done: boolean;
  stopped?: boolean;
}

function _loadThreads(): StoredThread[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    return raw ? (JSON.parse(raw) as StoredThread[]) : [];
  } catch {
    return [];
  }
}

function _saveThreads(t: StoredThread[]) {
  localStorage.setItem(THREADS_KEY, JSON.stringify(t));
}

/** Flatten stored groups into the flat message shape hydrateThread expects. */
function flattenGroups(groups: StoredGroup[]): ThreadMessage[] {
  const msgs: ThreadMessage[] = [];
  for (const g of groups) {
    if (g.prompt)
      msgs.push({ id: g.id + "_u", role: "user", member: null, content: g.prompt, round: g.round });
    for (const [label, text] of Object.entries(g.opinions)) {
      if (text)
        msgs.push({
          id: g.id + "_" + label,
          role: "opinion",
          member: label,
          archetype: g.archetypes?.[label] ?? null,
          content: text,
          round: g.round,
        });
    }
    if (g.verdict)
      msgs.push({
        id: g.id + "_v",
        role: "verdict",
        member: null,
        content: g.verdict,
        round: g.round,
      });
    if (g.stopped)
      msgs.push({
        id: g.id + "_stop",
        role: "system",
        member: null,
        content: "stopped",
        round: g.round,
      });
  }
  return msgs;
}

interface ThreadMessage {
  id: string;
  role: "user" | "opinion" | "verdict" | "system";
  member: string | null;
  archetype?: string | null;
  content: string;
  round: number;
}

/** Threads whose title or messages contain `q`; a message match carries a snippet. */
export async function searchThreads(q: string): Promise<(StoredThread & { snippet?: string })[]> {
  if (hostCan("threads")) {
    const needle = q.toLowerCase();
    return (await listThreads()).filter((t) => t.title.toLowerCase().includes(needle));
  }
  const res = await fetch(`/api/threads?q=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    threads?: { id: string; title: string; mode?: string; updatedAt?: string; snippet?: string }[];
  };
  return (data.threads ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    updated_at: new Date(t.updatedAt ?? Date.now()).getTime(),
    mode: t.mode,
    snippet: t.snippet,
  }));
}

export async function listThreads(): Promise<StoredThread[]> {
  return (await loadThreadList()).threads;
}

/** `failed` keeps "the server did not answer" apart from "nothing asked yet". */
export async function loadThreadList(): Promise<{ threads: StoredThread[]; failed: boolean }> {
  if (hostCan("threads")) {
    const threads = await hostInvoke<StoredThread[]>("threads", "listThreads");
    return { threads, failed: false };
  }
  const local = _loadThreads();
  try {
    const res = await fetch("/api/threads");
    if (res.ok) {
      // API shape: { id, title, mode?, updatedAt (ISO) } — mapped to the
      // localStorage StoredThread shape so callers see one interface.
      const data = (await res.json()) as {
        threads?: { id: string; title: string; mode?: string; updatedAt?: string }[];
      };
      const apiThreads: StoredThread[] = (data.threads ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        updated_at: new Date(t.updatedAt ?? Date.now()).getTime(),
        mode: t.mode,
      }));
      // One-time migration: threads created while the API was unreachable
      // exist only in localStorage and would shadow the (empty) server list
      // forever. Push them on the first successful contact so the API stays
      // the single truth; the merged view keeps them visible this load, and a
      // failed push stays visible and retries next load. localStorage remains
      // an offline cache only.
      const known = new Set(apiThreads.map((t) => t.id));
      const missing = local.filter((t) => !known.has(t.id));
      for (const t of missing) {
        try {
          await fetch("/api/threads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: t.id, title: t.title, mode: t.mode }),
          });
        } catch {
          /* keep below — retried on the next load */
        }
      }
      return {
        threads: [...apiThreads, ...missing].sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)),
        failed: false,
      };
    }
  } catch {
    /* fall through to localStorage */
  }
  return { threads: local, failed: true };
}

export async function createThread(title?: string, mode?: string): Promise<string> {
  if (hostCan("threads")) return hostInvoke<string>("threads", "createThread", title, mode);
  const id = crypto.randomUUID();
  try {
    const res = await fetch("/api/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, title: title ?? "New question", mode }),
    });
    if (res.ok) return id;
  } catch {
    /* fall through to localStorage */
  }
  const threads = _loadThreads();
  threads.unshift({ id, title: title ?? "New question", updated_at: Date.now(), mode });
  _saveThreads(threads);
  return id;
}

/** Retitle / set mode so "Recent Deliberations" shows a real title, not "New deliberation". */
export async function updateThreadMeta(
  id: string,
  patch: { title?: string; mode?: string },
): Promise<void> {
  if (hostCan("threads")) {
    await hostInvoke("threads", "updateThreadMeta", id, patch);
    return;
  }
  try {
    await fetch(`/api/threads/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  } catch {
    /* localStorage mirror below */
  }
  const threads = _loadThreads();
  const idx = threads.findIndex((t) => t.id === id);
  if (idx >= 0) {
    threads[idx] = {
      ...threads[idx],
      title: patch.title ?? threads[idx].title,
      mode: patch.mode ?? threads[idx].mode,
      updated_at: Date.now(),
    };
    _saveThreads(threads);
  }
}

export async function deleteThread(id: string) {
  if (hostCan("threads")) return hostInvoke("threads", "deleteThread", id);
  try {
    await fetch(`/api/threads/${id}`, { method: "DELETE" });
  } catch {
    /* localStorage mirror below */
  }
  _saveThreads(_loadThreads().filter((t) => t.id !== id));
  localStorage.removeItem(MSGS_PREFIX + id);
}

// ── Message persistence helpers ────────────────────────────────────────────────

function _loadGroups(threadId: string): StoredGroup[] {
  try {
    const raw = localStorage.getItem(MSGS_PREFIX + threadId);
    return raw ? (JSON.parse(raw) as StoredGroup[]) : [];
  } catch {
    return [];
  }
}

/** Persist finalized MsgGroups for a thread. Call after a round completes (done=true). */
export async function saveGroups(threadId: string, groups: StoredGroup[]) {
  // Always mirror to localStorage (offline cache + dev fallback).
  localStorage.setItem(MSGS_PREFIX + threadId, JSON.stringify(groups));
  try {
    const msgs = flattenGroups(groups);
    if (msgs.length === 0) return;
    await fetch(`/api/threads/${threadId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: msgs }),
    });
  } catch {
    /* localStorage copy already saved */
  }
}

/** True while the server is still writing an answer in this thread. */
export async function isAnswering(threadId: string): Promise<boolean> {
  if (hostCan("threads")) return false;
  const res = await fetch(`/api/threads/${threadId}/messages`).catch(() => null);
  if (!res?.ok) return false;
  return ((await res.json()) as { answering?: boolean }).answering === true;
}

export async function getMessages(threadId: string) {
  if (hostCan("threads")) return hostInvoke<ThreadMessage[]>("threads", "getMessages", threadId);
  try {
    const res = await fetch(`/api/threads/${threadId}/messages`);
    if (res.ok) {
      const data = (await res.json()) as { messages?: ThreadMessage[] };
      if (Array.isArray(data.messages) && data.messages.length > 0) return data.messages;
    }
  } catch {
    /* fall through to localStorage */
  }
  // Deserialize stored groups into the flat message format hydrateThread expects
  return flattenGroups(_loadGroups(threadId));
}

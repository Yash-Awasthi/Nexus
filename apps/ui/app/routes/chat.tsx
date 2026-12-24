// SPDX-License-Identifier: Apache-2.0
import { Download, History, MessageSquarePlus, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import type { Route } from "./+types/chat";

import { Composer } from "~/components/chat/composer";
import { CouncilDialog } from "~/components/chat/council-dialog";
import { EmptyState } from "~/components/chat/empty-state";
import { Round } from "~/components/chat/round";
import { saveCouncil } from "~/components/chat/save-council";
import { ThreadList } from "~/components/chat/thread-list";
import { ThreadOptions } from "~/components/chat/thread-options";
import {
  type Mention,
  type MsgGroup,
  type Thread,
  type ArchetypeOption,
  threadTitle,
  exportMarkdown,
  download,
} from "~/components/chat/types";
import { useAnswerSettings } from "~/components/chat/use-answer-settings";
import { useCopy } from "~/components/chat/use-copy";
import { useReadAloud } from "~/components/chat/use-read-aloud";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { loadCouncilMembers, syncCouncilFromServer, type CouncilMember } from "~/lib/council";
import {
  createThread,
  deleteThread,
  deliberate,
  getMessages,
  listThreads,
  onDone,
  onNotice,
  onLive,
  onOpinion,
  onVerdict,
  saveGroups,
  stopDeliberation,
  updateThreadMeta,
  type MoleculeOpinion,
} from "~/lib/deliberate";
import { hostCan, hostOn } from "~/lib/host";
import {
  canQueueOffline,
  isNetworkFailure,
  offlineNotice,
  queueOffline,
  queuedInsteadOfFailed,
  readOfflineState,
} from "~/lib/offline-notice";
import { applySTM } from "~/lib/stm";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Council · Nexus" }];
}

export default function Chat() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const location = useLocation();

  const [council, setCouncil] = useState<CouncilMember[]>(() => loadCouncilMembers());
  const [archetypes, setArchetypes] = useState<ArchetypeOption[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadId, setThreadId] = useState(routeId ?? "");
  const [groups, setGroups] = useState<MsgGroup[]>([]);
  const [streaming, setStreaming] = useState(false);
  const streamingRef = useRef(false);
  const [input, setInput] = useState(() => search.get("q") ?? "");
  /** Prompts the host is holding because the API was unreachable, when it can hold any. */
  const [queued, setQueued] = useState(0);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const settings = useAnswerSettings();
  const { blind, activeSTM, templateId } = settings;
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [showCouncil, setShowCouncil] = useState(() => search.get("models") === "1");
  const [showThreads, setShowThreads] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const { copied, copy } = useCopy();
  const { speaking, speak } = useReadAloud();

  const askedRef = useRef(false);
  const sendRef = useRef<(text?: string) => Promise<void>>(async () => undefined);
  const councilRef = useRef(council);
  councilRef.current = council;
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;

  /** Keep the queued-prompt count true while the page is open: the tray flushes on its own. */
  useEffect(() => {
    if (!canQueueOffline()) return;
    let live = true;
    const read = () => {
      void readOfflineState().then((state) => {
        if (live && state) setQueued(state.queued);
      });
    };
    read();
    const timer = setInterval(read, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  // ── Load council, archetypes, preferences, threads ──────────────────────────
  useEffect(() => {
    void syncCouncilFromServer().then((members) => {
      setCouncil(members);
      // A question typed on Home. Sent after the sync, because the models come from that list, and
      // cleared first, because the browser keeps this state across a reload.
      const ask = (location.state as { ask?: string } | null)?.ask;
      if (!ask || askedRef.current) return;
      askedRef.current = true;
      navigate("/chat", { replace: true, state: null });
      void sendRef.current(ask);
    });
    void fetch("/api/archetypes")
      .then((r) => (r.ok ? r.json() : { archetypes: [] }))
      .then((d: { archetypes?: ArchetypeOption[] }) => setArchetypes(d.archetypes ?? []))
      .catch(() => undefined);
    void listThreads().then((t) => setThreads(t as Thread[]));
  }, []);

  useEffect(() => setRevealed(new Set()), [blind]);

  const hydrateThread = useCallback(async (id: string) => {
    const idToLabel = Object.fromEntries(councilRef.current.map((c) => [c.id, c.label]));
    const msgs = (await getMessages(id)) as {
      id: string;
      role: string;
      member: string | null;
      archetype?: string | null;
      content: string;
      round: number;
    }[];
    const byRound: Record<number, MsgGroup> = {};
    for (const m of msgs) {
      byRound[m.round] ??= {
        id: m.id,
        round: m.round,
        prompt: "",
        opinions: {},
        verdict: "",
        error: "",
        done: true,
      };
      if (m.role === "user") byRound[m.round].prompt = m.content;
      if (m.role === "opinion" && m.member) {
        const label = idToLabel[m.member] ?? m.member;
        byRound[m.round].opinions[label] = m.content;
        if (m.archetype)
          byRound[m.round].archetypes = { ...byRound[m.round].archetypes, [label]: m.archetype };
      }
      if (m.role === "verdict") byRound[m.round].verdict = m.content;
    }
    if (threadIdRef.current === id)
      setGroups(Object.values(byRound).sort((a, b) => a.round - b.round));
  }, []);

  // The URL names the thread; a send on a blank page creates one and moves here.
  useEffect(() => {
    if (!routeId) {
      if (!streamingRef.current) {
        setThreadId("");
        setGroups([]);
      }
      return;
    }
    if (routeId === threadIdRef.current && groups.length) return;
    setThreadId(routeId);
    threadIdRef.current = routeId;
    setGroups([]);
    void hydrateThread(routeId);
  }, [routeId, hydrateThread]);

  // ── Stream events ────────────────────────────────────────────────────────────
  useEffect(() => {
    const offStarted = hostCan("deliberate")
      ? hostOn("deliberation:started", () => {
          streamingRef.current = true;
          setStreaming(true);
        })
      : () => {};
    const patchLast = (fn: (g: MsgGroup) => MsgGroup) =>
      setGroups((prev) => (prev.length ? [...prev.slice(0, -1), fn(prev[prev.length - 1])] : prev));

    const offOpinion = onOpinion((d: MoleculeOpinion) =>
      patchLast((g) => ({
        ...g,
        opinions: { ...g.opinions, [d.label]: (g.opinions[d.label] ?? "") + d.text },
        archetypes: d.archetype ? { ...g.archetypes, [d.label]: d.archetype } : g.archetypes,
      })),
    );
    const offVerdict = onVerdict((d) => patchLast((g) => ({ ...g, verdict: g.verdict + d.text })));
    const offNotice = onNotice(({ message }) => patchLast((g) => ({ ...g, notice: message })));
    const offLive = onLive(({ url }) => patchLast((g) => ({ ...g, liveUrl: url })));
    const offDone = onDone((d) => {
      streamingRef.current = false;
      setStreaming(false);
      setGroups((prev) => {
        if (!prev.length) return prev;
        const last = { ...prev[prev.length - 1], done: true };
        const next = [...prev.slice(0, -1), last];
        if (!hostCan("threads")) void saveGroups(threadIdRef.current, next);
        if (d.round === 1 && last.prompt) {
          const title = threadTitle(last.prompt);
          setThreads((ts) => ts.map((t) => (t.id === threadIdRef.current ? { ...t, title } : t)));
          void updateThreadMeta(threadIdRef.current, { title });
        }
        return next;
      });
    });
    return () => {
      offStarted();
      offOpinion();
      offVerdict();
      offNotice();
      offLive();
      offDone();
    };
  }, []);

  // Keep a reload mid-stream from losing the exchange.
  useEffect(() => {
    if (hostCan("threads") || !groups.length || !threadIdRef.current) return;
    const t = setTimeout(() => void saveGroups(threadIdRef.current, groups), 600);
    return () => clearTimeout(t);
  }, [groups]);

  useEffect(() => {
    if (streaming) endRef.current?.scrollIntoView({ block: "end" });
  }, [groups, streaming]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        taRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // ── Actions ──────────────────────────────────────────────────────────────────
  const send = useCallback(
    async (text?: string) => {
      const prompt = (text ?? input).trim();
      if (!prompt || streamingRef.current) return;
      streamingRef.current = true;
      setStreaming(true);
      setInput("");
      const sentMentions = mentions.map(({ type, value }) => ({ type, value }));
      setMentions([]);

      let id = threadIdRef.current;
      if (!id) {
        const title = threadTitle(prompt);
        id = await createThread(title);
        threadIdRef.current = id;
        setThreadId(id);
        setThreads((prev) => [{ id, title, updated_at: Date.now() }, ...prev]);
        navigate(`/chat/${id}`, { replace: true });
      }

      const round = groups.length + 1;
      setGroups((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          round,
          prompt,
          opinions: {},
          verdict: "",
          error: "",
          done: false,
        },
      ]);
      try {
        await deliberate({
          threadId: id,
          message: prompt,
          round,
          preamble: applySTM("", activeSTM),
          mentions: sentMentions,
          ...(templateId ? { templateId } : {}),
        });
      } catch (err) {
        const raw = err instanceof Error ? err.message : "The deliberation failed.";
        streamingRef.current = false;
        setStreaming(false);
        // A connection failure is the one case where the text is worth keeping: the host has a file
        // and a flush timer, so the prompt goes there instead of only into an error message.
        const held = isNetworkFailure(raw) ? await queueOffline(prompt, id) : null;
        if (held !== null) setQueued(held);
        const msg =
          held !== null
            ? queuedInsteadOfFailed(held)
            : /\b40[13]\b/.test(raw)
              ? "Your session expired. Sign in again, then resend."
              : raw;
        setGroups((prev) =>
          prev.length
            ? [...prev.slice(0, -1), { ...prev[prev.length - 1], error: msg, done: true }]
            : prev,
        );
      }
    },
    [input, mentions, groups.length, activeSTM, templateId, navigate],
  );
  sendRef.current = send;

  const stop = () => {
    streamingRef.current = false;
    setStreaming(false);
    stopDeliberation();
    setGroups((prev) => {
      if (!prev.length) return prev;
      const next = [...prev.slice(0, -1), { ...prev[prev.length - 1], done: true }];
      if (!hostCan("threads")) void saveGroups(threadIdRef.current, next);
      return next;
    });
  };

  const removeThread = async (id: string) => {
    await deleteThread(id);
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (id === threadIdRef.current) navigate("/chat");
  };

  const active = council.filter((m) => m.enabled);
  const archetypeName = useMemo(() => new Map(archetypes.map((a) => [a.id, a.name])), [archetypes]);
  const current = threads.find((t) => t.id === threadId);

  const threadList = (
    <ThreadList
      threads={threads}
      activeId={threadId}
      onPick={(id) => {
        setShowThreads(false);
        navigate(`/chat/${id}`);
      }}
      onNew={() => {
        setShowThreads(false);
        navigate("/chat");
      }}
      onDelete={removeThread}
    />
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-sidebar/40 xl:flex">
        {threadList}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 sm:px-4">
          <Button
            variant="ghost"
            size="icon-sm"
            className="xl:hidden"
            onClick={() => setShowThreads(true)}
            aria-label="Past deliberations"
          >
            <History />
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            {current?.title ?? "New deliberation"}
          </h1>
          {queued > 0 && (
            <span
              className="shrink-0 rounded-full border px-2 py-0.5 text-2xs text-muted-foreground"
              title={offlineNotice(queued)}
            >
              {queued} queued
            </span>
          )}
          {threadId && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowOptions(true)}
              aria-label="Thread options"
            >
              <SlidersHorizontal /> <span className="hidden sm:inline">Thread</span>
            </Button>
          )}
          {groups.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Export as Markdown"
              aria-label="Export as Markdown"
              onClick={() =>
                download(
                  `${(current?.title ?? "deliberation").slice(0, 40).replace(/[^a-z0-9]+/gi, "-")}.md`,
                  exportMarkdown(groups, current?.title ?? "Deliberation"),
                )
              }
            >
              <Download />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => navigate("/chat")}>
            <MessageSquarePlus /> <span className="hidden sm:inline">New</span>
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6">
            {groups.length === 0 ? (
              <EmptyState
                members={active}
                archetypeName={archetypeName}
                onEditCouncil={() => setShowCouncil(true)}
                onPick={(q) => {
                  setInput(q);
                  taRef.current?.focus();
                }}
              />
            ) : (
              <div className="space-y-10">
                {groups.map((g, gi) => (
                  <Round
                    key={g.id}
                    group={g}
                    members={active}
                    archetypeName={archetypeName}
                    live={gi === groups.length - 1 && !g.done && streaming}
                    blind={blind && !revealed.has(g.id)}
                    onReveal={() => setRevealed((s) => new Set(s).add(g.id))}
                    threadId={threadId}
                    copied={copied}
                    onCopy={copy}
                    speaking={speaking}
                    onSpeak={speak}
                  />
                ))}
                <div ref={endRef} />
              </div>
            )}
          </div>
        </div>

        <Composer
          input={input}
          setInput={setInput}
          mentions={mentions}
          setMentions={setMentions}
          taRef={taRef}
          active={active}
          settings={settings}
          streaming={streaming}
          onSend={() => void send()}
          onStop={stop}
          onEditCouncil={() => setShowCouncil(true)}
        />
      </div>

      <Sheet open={showThreads} onOpenChange={setShowThreads}>
        <SheetContent side="left" className="w-72 p-0" showCloseButton={false}>
          <SheetHeader className="sr-only">
            <SheetTitle>Past deliberations</SheetTitle>
          </SheetHeader>
          {threadList}
        </SheetContent>
      </Sheet>

      {threadId && (
        <ThreadOptions threadId={threadId} open={showOptions} onOpenChange={setShowOptions} />
      )}

      <CouncilDialog
        open={showCouncil}
        onOpenChange={setShowCouncil}
        council={council}
        archetypes={archetypes}
        onSave={(c) => saveCouncil(c, setCouncil)}
      />
    </div>
  );
}

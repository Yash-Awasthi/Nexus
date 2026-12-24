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
  fileName,
  download,
} from "~/components/chat/types";
import { useAnswerSettings } from "~/components/chat/use-answer-settings";
import { useCopy } from "~/components/chat/use-copy";
import { useReadAloud } from "~/components/chat/use-read-aloud";
import { useConfirm } from "~/components/confirm";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { loadCouncilMembers, syncCouncilFromServer, type CouncilMember } from "~/lib/council";
import {
  createThread,
  deleteThread,
  deliberate,
  getMessages,
  loadThreadList,
  onDone,
  onNotice,
  onLive,
  onOpinion,
  onVerdict,
  isAnswering,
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
import { cn } from "~/lib/utils";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Chat · Nexus" }];
}

export default function Chat() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const location = useLocation();

  const [council, setCouncil] = useState<CouncilMember[]>(() => loadCouncilMembers());
  const [archetypes, setArchetypes] = useState<ArchetypeOption[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadsFailed, setThreadsFailed] = useState(false);
  const [threadId, setThreadId] = useState(routeId ?? "");
  const [groups, setGroups] = useState<MsgGroup[]>([]);
  const [streaming, setStreaming] = useState(false);
  const streamingRef = useRef(false);
  /** This page holds the stream itself, as opposed to waiting for the server to finish one. */
  const ownStreamRef = useRef(false);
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
  const lastRef = useRef<HTMLDivElement | null>(null);
  const { copied, copy } = useCopy();
  const [confirm, confirmDialog] = useConfirm();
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
    void loadThreadList().then((r) => {
      setThreads(r.threads as Thread[]);
      setThreadsFailed(r.failed);
    });
  }, []);

  useEffect(() => setRevealed(new Set()), [blind]);

  const hydrateThread = useCallback(async (id: string) => {
    // Asked before the messages are read: an answer that ends in between is then already stored.
    const answering = await isAnswering(id);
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
        id: m.id.replace(/_u$/, ""),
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
      if (m.role === "system") byRound[m.round].stopped = true;
    }
    if (threadIdRef.current !== id || ownStreamRef.current) return;
    const rounds = Object.values(byRound).sort((a, b) => a.round - b.round);
    if (answering && rounds.length) rounds[rounds.length - 1].done = false;
    streamingRef.current = answering;
    setStreaming(answering);
    setGroups(rounds);
  }, []);

  // An answer that was still being written when this page opened: the server finishes and stores it.
  useEffect(() => {
    if (!streaming || ownStreamRef.current || !routeId) return;
    const timer = setInterval(() => void hydrateThread(routeId), 2000);
    return () => clearInterval(timer);
  }, [streaming, routeId, hydrateThread]);

  // The URL names the thread; a send on a blank page creates one and moves here.
  useEffect(() => {
    if (routeId && routeId === threadIdRef.current && groups.length) return;
    // Leaving an answer half-way: let go of the stream, and the server stores the rest.
    if (streamingRef.current) {
      stopDeliberation();
      ownStreamRef.current = false;
      streamingRef.current = false;
      setStreaming(false);
    }
    if (!routeId) {
      setThreadId("");
      threadIdRef.current = "";
      setGroups([]);
      return;
    }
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
      ownStreamRef.current = false;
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

  // Store what has arrived whenever the stream pauses, for a server that cannot finish it.
  useEffect(() => {
    if (!ownStreamRef.current || hostCan("threads") || !groups.length || !threadIdRef.current)
      return;
    const t = setTimeout(() => void saveGroups(threadIdRef.current, groups), 600);
    return () => clearTimeout(t);
  }, [groups]);

  // The newest question goes to the top of the view, with its final answer right under it.
  useEffect(() => {
    if (groups.length > 1) lastRef.current?.scrollIntoView({ block: "start" });
  }, [groups.length, threadId]);

  // ── Actions ──────────────────────────────────────────────────────────────────
  const send = useCallback(
    async (text?: string) => {
      const prompt = (text ?? input).trim();
      if (!prompt || streamingRef.current) return;
      ownStreamRef.current = true;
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
      const asked: MsgGroup = {
        id: crypto.randomUUID(),
        round,
        prompt,
        opinions: {},
        verdict: "",
        error: "",
        done: false,
      };
      setGroups((prev) => [...prev, asked]);
      // Saved before anything is sent, so the question survives whatever happens next.
      if (!hostCan("threads")) void saveGroups(id, [...groups, asked]);
      try {
        await deliberate({
          threadId: id,
          message: prompt,
          round,
          answerId: asked.id,
          preamble: applySTM("", activeSTM),
          mentions: sentMentions,
          ...(templateId ? { templateId } : {}),
        });
      } catch (err) {
        const raw = err instanceof Error ? err.message : "No answer came back. Try again.";
        ownStreamRef.current = false;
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
              ? "You have been signed out. Sign in, then ask again."
              : raw;
        setGroups((prev) =>
          prev.length
            ? [...prev.slice(0, -1), { ...prev[prev.length - 1], error: msg, done: true }]
            : prev,
        );
      }
    },
    [input, mentions, groups, activeSTM, templateId, navigate],
  );
  sendRef.current = send;

  const stop = () => {
    ownStreamRef.current = false;
    streamingRef.current = false;
    setStreaming(false);
    stopDeliberation();
    setGroups((prev) => {
      if (!prev.length) return prev;
      const next = [...prev.slice(0, -1), { ...prev[prev.length - 1], done: true, stopped: true }];
      if (!hostCan("threads")) void saveGroups(threadIdRef.current, next);
      return next;
    });
  };

  const removeThread = async (id: string) => {
    // The slide-out list is modal, so a question asked over it could not be answered.
    setShowThreads(false);
    const title = threads.find((t) => t.id === id)?.title ?? "this question";
    const ok = await confirm({
      title: "Delete this question?",
      body: `“${title}” and its answers will be deleted. This cannot be undone.`,
      action: "Delete",
    });
    if (!ok) return;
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
      failed={threadsFailed}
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
        <h1 className="sr-only">{current?.title ?? "New question"}</h1>
        <header
          className={cn(
            "flex h-12 shrink-0 items-center gap-2 border-b px-3 sm:px-4",
            !threadId && !queued && "xl:hidden",
          )}
        >
          <Button
            variant="ghost"
            size="icon-sm"
            className="xl:hidden"
            onClick={() => setShowThreads(true)}
            aria-label="Past questions"
          >
            <History />
          </Button>
          <span className="flex-1" />
          {queued > 0 && (
            <span
              className="shrink-0 rounded-full border px-2 py-0.5 text-2xs text-muted-foreground"
              title={offlineNotice(queued)}
            >
              {queued} waiting to send
            </span>
          )}
          {threadId && (
            <Button variant="ghost" size="sm" onClick={() => setShowOptions(true)}>
              <SlidersHorizontal /> Focus and limits
            </Button>
          )}
          {groups.length > 1 && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Download all answers"
              aria-label="Download all answers"
              onClick={() =>
                download(
                  fileName(current?.title),
                  exportMarkdown(groups, current?.title ?? "Answers"),
                )
              }
            >
              <Download />
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="md:hidden"
            onClick={() => navigate("/chat")}
          >
            <MessageSquarePlus /> New question
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="mx-auto w-full max-w-3xl py-6">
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
              <div className="space-y-12">
                {groups.map((g, gi) => (
                  <Round
                    key={g.id}
                    ref={gi === groups.length - 1 ? lastRef : undefined}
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
                    onAskAgain={streaming ? undefined : () => void send(g.prompt)}
                  />
                ))}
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
          followUp={groups.length > 0}
          onSend={() => void send()}
          onStop={stop}
          onEditCouncil={() => setShowCouncil(true)}
        />
      </div>

      <Sheet open={showThreads} onOpenChange={setShowThreads}>
        <SheetContent side="left" className="w-72 p-0" showCloseButton={false}>
          <SheetHeader className="sr-only">
            <SheetTitle>Past questions</SheetTitle>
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
      {confirmDialog}
    </div>
  );
}

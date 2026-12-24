// SPDX-License-Identifier: Apache-2.0
import { ArrowRight, KeyRound, MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";

import type { Route } from "./+types/home";

import { Page, Section } from "~/components/page";
import { PageError } from "~/components/states";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { canAnswer, syncCouncilFromServer, type CouncilMember } from "~/lib/council";
import { loadThreadList, type StoredThread } from "~/lib/deliberate";
import { orgApi } from "~/lib/org";
import { cn } from "~/lib/utils";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Home · Nexus" }];
}

interface PortfolioRow {
  id: string;
  name: string;
  status: string;
  running: number;
  agents: number;
  pendingApprovals: number;
  monthUsd: number;
}

interface InboxDigest {
  companies: {
    companyId: string;
    name: string;
    items: { kind: string; text: string; taskId?: string }[];
  }[];
  total: number;
}

function ago(ms: number) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export default function Home() {
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [threads, setThreads] = useState<StoredThread[] | null>(null);
  const [threadsFailed, setThreadsFailed] = useState(false);
  const [models, setModels] = useState<CouncilMember[] | null>(null);
  const [teams, setTeams] = useState<PortfolioRow[]>([]);
  const [inbox, setInbox] = useState<InboxDigest | null>(null);

  const loadThreads = () =>
    void loadThreadList().then((r) => {
      setThreads(Array.isArray(r.threads) ? r.threads : []);
      setThreadsFailed(r.failed);
    });

  useEffect(() => {
    // Every loader normalises what came back instead of trusting it: a restart or a version skew that
    // answers `{}` must not put the first page after sign-in on the error boundary.
    loadThreads();
    void syncCouncilFromServer().then((rows) => setModels(Array.isArray(rows) ? rows : []));
    void orgApi<{ companies?: PortfolioRow[] }>("/portfolio")
      .then((d) => setTeams(Array.isArray(d?.companies) ? d.companies : []))
      .catch(() => undefined);
    void orgApi<InboxDigest>("/inbox")
      .then((d) => setInbox(d && Array.isArray(d.companies) ? d : null))
      .catch(() => undefined);
  }, []);

  const ask = () => {
    const q = question.trim();
    // Chat sends it straight away; asking twice for one question is a step nobody needs.
    navigate("/chat", q ? { state: { ask: q } } : undefined);
  };

  const answering = (models ?? []).filter((m) => m.enabled && m.keySource !== "none");
  const waiting = (inbox?.companies ?? []).filter(
    (c) => Array.isArray(c.items) && c.items.length > 0,
  );

  return (
    <Page width="narrow">
      <form
        className="space-y-3 sm:pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
      >
        <h1 className="text-2xl font-semibold">What do you want to ask?</h1>
        <Textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask();
            }
          }}
          rows={3}
          placeholder="For example: should we move billing before the March release?"
          aria-label="Your question"
          className="min-h-24 text-base"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {answering.length > 0 && (
              <>
                {answering.map((m) => m.label).join(", ")} will answer.{" "}
                <Link to="/chat?models=1" className="text-primary hover:underline">
                  Change models
                </Link>
              </>
            )}
          </p>
          <Button type="submit" size="lg">
            Ask
          </Button>
        </div>
      </form>

      {models !== null && models.every((m) => m.keySource) && !canAnswer(models) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted p-4">
          <KeyRound className="size-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">Add an API key to get answers.</span> Groq, Gemini and
            Mistral have free ones.
          </p>
          <Button asChild size="sm">
            <Link to="/setup">Add a key</Link>
          </Button>
        </div>
      )}

      {waiting.length > 0 && (
        <Section title="Waiting for you">
          <ul className="divide-y">
            {waiting.map((c) => (
              <li key={c.companyId} className="py-2.5">
                <Link
                  to={`/org?c=${c.companyId}&inbox=open`}
                  className="text-sm font-medium hover:underline"
                >
                  {c.name}
                </Link>
                <ul className="mt-1 space-y-1">
                  {c.items.slice(0, 4).map((it, i) => (
                    <li key={i} className="flex gap-2 text-sm text-muted-foreground">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-1.5 size-1.5 shrink-0 rounded-full",
                          it.kind === "blocked" ? "bg-destructive" : "bg-warning",
                        )}
                      />
                      <span className="line-clamp-2">{it.text}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Recent questions"
        actions={
          threads && threads.length > 6 ? (
            <Button asChild variant="ghost" size="sm">
              <Link to="/chat">
                See all <ArrowRight />
              </Link>
            </Button>
          ) : undefined
        }
      >
        {threads === null ? (
          <ListSkeleton />
        ) : threads.length === 0 && threadsFailed ? (
          <PageError
            title="Your questions could not be loaded"
            message="Nothing is lost. Check that Nexus is running, then try again."
            onRetry={loadThreads}
            className="mx-0 my-2 sm:mx-0"
          />
        ) : threads.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You have not asked anything yet. Your questions will be listed here.
          </p>
        ) : (
          <ul className="divide-y">
            {threads.slice(0, 6).map((t) => (
              <li key={t.id}>
                <Link to={`/chat/${t.id}`} className="group flex items-center gap-3 py-2.5">
                  <MessageSquare
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm group-hover:underline">
                    {t.title || "Untitled"}
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {ago(t.updated_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {teams.length > 0 && (
        <Section title="AI teams">
          <ul className="divide-y">
            {teams.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/org?c=${c.id}${c.pendingApprovals ? "&tab=approvals" : ""}`}
                  className="group flex items-center gap-3 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium group-hover:underline">
                      {c.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {c.agents} {c.agents === 1 ? "agent" : "agents"}, {c.running} working, $
                      {c.monthUsd.toFixed(2)} this month
                    </span>
                  </span>
                  {c.pendingApprovals > 0 && (
                    <Badge variant="secondary">{c.pendingApprovals} to approve</Badge>
                  )}
                  {c.status !== "active" && <Badge variant="outline">{c.status}</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2 py-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-8 animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  );
}

// SPDX-License-Identifier: Apache-2.0
import { Check, Copy, Eye, Radio, TriangleAlert, Volume2, VolumeX } from "lucide-react";

import { RateAnswer } from "~/components/RateAnswer";
import { MemberCard } from "~/components/chat/member-card";
import { type MsgGroup, SWATCH } from "~/components/chat/types";
import { SendToCompany } from "~/components/org/SendToCompany";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { type CouncilMember } from "~/lib/council";
import { Markdown } from "~/lib/markdown";
import { verdictParts } from "~/lib/opinion";
import { cn } from "~/lib/utils";

export function Round({
  group,
  members,
  archetypeName,
  live,
  blind,
  onReveal,
  threadId,
  copied,
  onCopy,
  speaking,
  onSpeak,
}: {
  group: MsgGroup;
  members: CouncilMember[];
  archetypeName: Map<string, string>;
  live: boolean;
  blind: boolean;
  onReveal: () => void;
  threadId: string;
  copied: string | null;
  onCopy: (key: string, text: string) => void;
  speaking: boolean;
  onSpeak: (text: string) => void;
}) {
  const labels = [
    ...new Set([...(live ? members.map((m) => m.label) : []), ...Object.keys(group.opinions)]),
  ];
  const byLabel = new Map(members.map((m, i) => [m.label, { m, i }]));

  return (
    <section className="space-y-4">
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm whitespace-pre-wrap text-primary-foreground">
          {group.prompt}
        </div>
      </div>

      {group.notice && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          {group.notice}
        </p>
      )}
      {group.error && (
        <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {group.error}
        </p>
      )}

      {labels.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Round {group.round} · {labels.length} perspectives
            </span>
            {group.liveUrl && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void navigator.clipboard?.writeText(location.origin + group.liveUrl)}
                title="Anyone with this link can watch this answer for the next hour"
              >
                <Radio /> Copy watch link
              </Button>
            )}
            {blind && (
              <Button variant="ghost" size="sm" onClick={onReveal}>
                <Eye /> Reveal members
              </Button>
            )}
          </div>
          <div
            className={cn(
              "grid gap-3",
              labels.length > 1 && "md:grid-cols-2",
              labels.length > 2 && "xl:grid-cols-3",
            )}
          >
            {labels.map((label, i) => {
              const entry = byLabel.get(label);
              const text = group.opinions[label] ?? "";
              const persona =
                group.archetypes?.[label] ??
                (entry?.m.archetypeId ? archetypeName.get(entry.m.archetypeId) : undefined);
              return (
                <MemberCard
                  key={label}
                  label={blind ? `Member ${String.fromCharCode(65 + i)}` : label}
                  persona={blind ? undefined : persona}
                  model={blind ? undefined : entry?.m.model}
                  swatch={SWATCH[(entry?.i ?? i) % SWATCH.length]}
                  text={text}
                  live={live}
                  copyKey={`${group.id}:${label}`}
                  copied={copied}
                  onCopy={onCopy}
                />
              );
            })}
          </div>
        </>
      )}

      {(group.verdict || live) && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
          <div className="mb-2 flex flex-wrap items-center gap-1">
            <span className="mr-auto text-sm font-semibold">Synthesis</span>
            {group.verdict && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy synthesis"
                  title="Copy"
                  onClick={() => onCopy(`v:${group.id}`, group.verdict)}
                >
                  {copied === `v:${group.id}` ? <Check /> : <Copy />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={speaking ? "Stop reading" : "Read aloud"}
                  title={speaking ? "Stop reading" : "Read aloud"}
                  onClick={() => onSpeak(group.verdict)}
                >
                  {speaking ? <VolumeX /> : <Volume2 />}
                </Button>
              </>
            )}
            {group.done && group.verdict && (
              <>
                <RateAnswer
                  sessionId={threadId || group.id}
                  messageId={group.id}
                  prompt={group.prompt}
                  answer={group.verdict}
                  model="council"
                />
                <SendToCompany question={group.prompt} verdict={group.verdict} />
              </>
            )}
          </div>
          {group.verdict ? (
            <VerdictBody text={group.verdict} live={live} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
              Waiting for the members to finish…
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function VerdictBody({ text, live }: { text: string; live: boolean }) {
  const { status, body } = verdictParts(text);
  return (
    <div className="space-y-3">
      {status && (
        <Badge variant="outline" className="h-auto py-1 whitespace-normal">
          {status}
        </Badge>
      )}
      {body ? (
        <div className="text-sm leading-relaxed">
          <Markdown text={body} />
        </div>
      ) : (
        live && <p className="text-sm text-muted-foreground">The chair is writing the synthesis…</p>
      )}
    </div>
  );
}

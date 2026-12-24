// SPDX-License-Identifier: Apache-2.0
import {
  Check,
  Copy,
  Download,
  Eye,
  Radio,
  RotateCcw,
  TriangleAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";

import { RateAnswer } from "~/components/RateAnswer";
import { MemberAnswer } from "~/components/chat/member-answer";
import { download, exportMarkdown, fileName, type MsgGroup } from "~/components/chat/types";
import { SendToCompany } from "~/components/org/SendToCompany";
import { Button } from "~/components/ui/button";
import { type CouncilMember } from "~/lib/council";
import { isErrorOpinion } from "~/lib/deliberate";
import { Markdown } from "~/lib/markdown";
import { opinionParts, plainVerdict, verdictParts } from "~/lib/opinion";
import { cn } from "~/lib/utils";

/** One question, its final answer, where the models differ, then what each of them said. */
export function Round({
  ref,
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
  onAskAgain,
}: {
  ref?: React.Ref<HTMLElement>;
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
  onAskAgain?: () => void;
}) {
  const [linkCopied, setLinkCopied] = useState(false);
  const labels = [
    ...new Set([...(live ? members.map((m) => m.label) : []), ...Object.keys(group.opinions)]),
  ];
  const byLabel = new Map(members.map((m) => [m.label, m]));
  const answered = Object.values(group.opinions).filter(
    (text) => text && !isErrorOpinion({ text }),
  );
  const { status, disagree, body } = verdictParts(group.verdict);
  // With one model there is nothing to combine, so its answer is the answer.
  const single = !group.verdict && labels.length === 1;
  const last = single ? opinionParts(answered[0] ?? "").at(-1) : undefined;
  const final = single ? [last?.body, last?.final].filter(Boolean).join("\n\n") : body;
  const copyText = group.verdict ? plainVerdict(group.verdict) : final;
  const long = group.prompt.length > 160;
  const empty = group.done && answered.length === 0 && !group.verdict;

  return (
    <section ref={ref} className="scroll-mt-4 space-y-6">
      <div className="space-y-1.5">
        <h2
          className={cn(
            "wrap-anywhere whitespace-pre-wrap",
            long ? "text-base" : "text-xl font-semibold sm:text-2xl",
          )}
        >
          {group.prompt}
        </h2>
        <p className="text-sm text-muted-foreground" role={live ? "status" : undefined}>
          {live
            ? `${labels.length || "Your"} ${labels.length === 1 ? "model is" : "models are"} answering. You can leave this page; the answer will be here when you return.`
            : group.stopped
              ? "You stopped this answer."
              : status
                ? `${status}.`
                : answered.length > 0 &&
                  `Answered by ${answered.length} ${answered.length === 1 ? "model" : "models"}.`}
        </p>
      </div>

      {group.notice && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          {group.notice}
        </p>
      )}
      {(group.error || (empty && !group.stopped)) && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
        >
          <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {group.error || "No answer was saved for this question."}
          </span>
          {onAskAgain && (
            <Button variant="outline" size="sm" onClick={onAskAgain}>
              <RotateCcw /> Ask again
            </Button>
          )}
        </div>
      )}

      {(final || (live && !single)) && (
        <div className="space-y-2">
          <h3 className="font-semibold">{single ? "Answer" : "Final answer"}</h3>
          {final ? (
            <div className="leading-relaxed">
              <Markdown text={final} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Written after every model has answered. Their answers appear below as they arrive.
            </p>
          )}
        </div>
      )}

      {disagree && !/where (it|they) disagree/i.test(body) && (
        <div className="space-y-2">
          <h3 className="font-semibold">Where they disagree</h3>
          <p className="text-sm">
            {blind ? "Show the model names to see who said what." : disagree}
          </p>
        </div>
      )}

      {labels.length > 0 && !(single && final && !live) && (
        <div>
          <div className="flex min-h-9 items-center justify-between gap-2">
            <h3 className="font-semibold">Each model&apos;s answer</h3>
            {blind && (
              <Button variant="ghost" size="sm" onClick={onReveal}>
                <Eye /> Show model names
              </Button>
            )}
          </div>
          <ul className="divide-y border-y">
            {labels.map((label, i) => {
              const member = byLabel.get(label);
              const role =
                group.archetypes?.[label] ??
                (member?.archetypeId ? archetypeName.get(member.archetypeId) : undefined);
              const name = blind ? `Model ${String.fromCharCode(65 + i)}` : label;
              return (
                <MemberAnswer
                  key={label}
                  label={name}
                  role={blind ? undefined : role}
                  model={blind ? undefined : member?.model}
                  text={group.opinions[label] ?? ""}
                  live={live}
                  copied={copied === `${group.id}:${label}`}
                  onCopy={(text) => onCopy(`${group.id}:${label}`, text)}
                />
              );
            })}
          </ul>
        </div>
      )}

      {(copyText || group.liveUrl) && (
        <div className="flex flex-wrap items-center gap-2">
          {copyText && (
            <>
              <Button variant="outline" size="sm" onClick={() => onCopy(`v:${group.id}`, copyText)}>
                {copied === `v:${group.id}` ? <Check /> : <Copy />}
                {copied === `v:${group.id}` ? "Copied" : "Copy"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  download(fileName(group.prompt), exportMarkdown([group], group.prompt))
                }
              >
                <Download /> Download
              </Button>
            </>
          )}
          {group.done && copyText && <SendToCompany question={group.prompt} verdict={copyText} />}
          {live && group.liveUrl && (
            <Button
              variant="ghost"
              size="sm"
              title="Anyone with this link can watch this answer for the next hour"
              onClick={() =>
                void navigator.clipboard
                  .writeText(location.origin + group.liveUrl)
                  .then(() => setLinkCopied(true))
              }
            >
              <Radio /> {linkCopied ? "Link copied" : "Copy a link to watch"}
            </Button>
          )}
          {copyText && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={speaking ? "Stop reading" : "Read aloud"}
              title={speaking ? "Stop reading" : "Read aloud"}
              onClick={() => onSpeak(copyText)}
            >
              {speaking ? <VolumeX /> : <Volume2 />}
            </Button>
          )}
          {group.done && copyText && (
            <RateAnswer
              sessionId={threadId || group.id}
              messageId={group.id}
              prompt={group.prompt}
              answer={copyText}
              model="council"
            />
          )}
        </div>
      )}
    </section>
  );
}

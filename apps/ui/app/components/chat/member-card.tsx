// SPDX-License-Identifier: Apache-2.0
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { isErrorOpinion } from "~/lib/deliberate";
import { Markdown } from "~/lib/markdown";
import { opinionParts } from "~/lib/opinion";
import { cn } from "~/lib/utils";

export function MemberCard({
  label,
  persona,
  model,
  swatch,
  text,
  live,
  copyKey,
  copied,
  onCopy,
}: {
  label: string;
  persona?: string;
  model?: string;
  swatch: string;
  text: string;
  live: boolean;
  copyKey: string;
  copied: string | null;
  onCopy: (key: string, text: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const failed = isErrorOpinion({ text });
  const long = text.length > 900;

  return (
    <article className="flex min-w-0 flex-col rounded-xl border bg-card">
      <header className="flex items-start gap-2 border-b px-3.5 py-2.5">
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", swatch)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{label}</p>
          {(persona || model) && (
            <p className="truncate text-xs text-muted-foreground">
              {persona}
              {persona && model ? " · " : ""}
              {model}
            </p>
          )}
        </div>
        {text && !failed && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Copy ${label}`}
            onClick={() => onCopy(copyKey, text)}
          >
            {copied === copyKey ? <Check /> : <Copy />}
          </Button>
        )}
      </header>
      <div className="px-3.5 py-3 text-sm leading-relaxed">
        {failed ? (
          <p className="flex items-start gap-2 text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {text.replace(/^\[[^\]]{1,64} error: /, "").replace(/\]$/, "")}
          </p>
        ) : text ? (
          <div className={cn("space-y-3", long && !expanded && "line-clamp-[14]")}>
            {opinionParts(text).map((part, i) => (
              <div key={i} className="space-y-2">
                {i > 0 && (
                  <p className="flex items-center gap-2 text-2xs font-medium text-muted-foreground">
                    <span className="h-px flex-1 bg-border" /> After reading the others
                    <span className="h-px flex-1 bg-border" />
                  </p>
                )}
                {part.body && <Markdown text={part.body} />}
                {part.final && (
                  <div className="rounded-lg border-l-2 border-primary bg-primary/5 px-3 py-2">
                    <p className="text-2xs font-medium text-primary">Final position</p>
                    <Markdown text={part.final} />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : live ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" /> Thinking…
          </p>
        ) : (
          <p className="text-muted-foreground">No answer.</p>
        )}
        {long && !failed && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-2 text-xs font-medium text-primary hover:underline"
          >
            {expanded ? "Show less" : "Show all"}
          </button>
        )}
      </div>
    </article>
  );
}

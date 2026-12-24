// SPDX-License-Identifier: Apache-2.0
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { isErrorOpinion } from "~/lib/deliberate";
import { Markdown } from "~/lib/markdown";
import { opinionParts } from "~/lib/opinion";
import { cn } from "~/lib/utils";

/** One model's row: where it ended up, with everything it said on the way behind a button. */
export function MemberAnswer({
  label,
  role,
  model,
  text,
  live,
  copied,
  onCopy,
}: {
  label: string;
  role?: string;
  model?: string;
  text: string;
  live: boolean;
  copied: boolean;
  onCopy: (text: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const failed = isErrorOpinion({ text });
  const parts = opinionParts(text).filter((p) => p.body || p.final);
  const last = parts.at(-1);
  const short = last?.final || last?.body || "";
  const more = parts.length > 1 || (!!last?.final && !!last.body) || short.length > 500;

  return (
    <li className="grid gap-x-5 gap-y-2 py-4 sm:grid-cols-[9rem_1fr]">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{label}</p>
        {role && <p className="truncate text-sm text-muted-foreground">{role}</p>}
        {model && (
          <p className="truncate text-xs text-muted-foreground" title={model}>
            {model}
          </p>
        )}
      </div>
      <div className="min-w-0 text-sm leading-relaxed">
        {failed ? (
          <p className="flex items-start gap-2 text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="wrap-anywhere">
              {text.replace(/^[\s\S]*?\[[^\]]{1,64} error: /, "").replace(/\]$/, "")}
            </span>
          </p>
        ) : !short ? (
          <p className="text-muted-foreground">{live ? "Writing…" : "No answer."}</p>
        ) : expanded ? (
          <div className="space-y-4">
            {parts.map((part, i) => (
              <div key={i} className="space-y-2">
                {parts.length > 1 && (
                  <p className="text-xs font-medium text-muted-foreground">
                    {i === 0 ? "First answer" : "After reading the others"}
                  </p>
                )}
                {part.body && <Markdown text={part.body} />}
                {part.final && (
                  <div className="border-l-2 border-primary pl-3">
                    <Markdown text={part.final} />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className={cn(short.length > 500 && "line-clamp-6")}>
            <Markdown text={short} />
          </div>
        )}
        {!failed && short && (
          <div className="mt-2 -ml-2.5 flex gap-1">
            {more && (
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-label={`${expanded ? "Show less of" : "Show all of"} ${label}'s answer`}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? "Show less" : "Show all"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Copy ${label}'s answer`}
              onClick={() => onCopy(short)}
            >
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

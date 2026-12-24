// SPDX-License-Identifier: Apache-2.0
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { type Thread } from "~/components/chat/types";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { searchThreads } from "~/lib/deliberate";
import { cn } from "~/lib/utils";

export function ThreadList({
  threads,
  failed = false,
  activeId,
  onPick,
  onNew,
  onDelete,
}: {
  threads: Thread[];
  failed?: boolean;
  activeId: string;
  onPick: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Thread[] | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits(null);
      return;
    }
    const timer = setTimeout(() => {
      void searchThreads(q)
        .then((found) => setHits(found as Thread[]))
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);
  const shown = hits?.filter((h) => threads.some((t) => t.id === h.id)) ?? threads;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
        <span className="text-sm font-medium">Past questions</span>
        <Button variant="ghost" size="icon-sm" onClick={onNew} aria-label="New question">
          <Plus />
        </Button>
      </div>
      <div className="shrink-0 border-b p-2">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search past questions"
          aria-label="Search past questions"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {shown.length === 0 ? (
          <p
            role={failed ? "alert" : "status"}
            data-state={failed ? "error" : "empty"}
            className="px-2 py-6 text-center text-xs text-muted-foreground"
          >
            {failed
              ? "Your past questions could not be loaded. Reload the page to try again."
              : query.trim()
                ? "Nothing matches."
                : "Questions you ask will be listed here."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {shown.map((t) => (
              <li key={t.id} className="group relative">
                <button
                  type="button"
                  onClick={() => onPick(t.id)}
                  className={cn(
                    "w-full truncate rounded-md px-2.5 py-2 pr-8 text-left text-sm hover:bg-accent",
                    t.id === activeId && "bg-accent font-medium",
                  )}
                >
                  {t.title || "Untitled"}
                  {t.snippet && (
                    <span className="block truncate text-xs font-normal text-muted-foreground">
                      {t.snippet}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(t.id)}
                  aria-label={`Delete ${t.title}`}
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-muted-foreground group-hover:opacity-100 xl:opacity-0 hover:text-destructive focus-visible:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

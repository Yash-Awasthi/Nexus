// SPDX-License-Identifier: Apache-2.0
import { TriangleAlert, Users } from "lucide-react";
import { Link } from "react-router";

import { SWATCH } from "~/components/chat/types";
import { Button } from "~/components/ui/button";
import { type CouncilMember } from "~/lib/council";
import { cn } from "~/lib/utils";

const STARTERS = [
  "Should we rewrite our monolith as services this year?",
  "What are the strongest arguments against a four-day work week?",
  "Review this pricing idea: $0 base plan, pay per seat above five.",
  "Which evidence would change your mind about remote work productivity?",
];

export function EmptyState({
  members,
  archetypeName,
  onEditCouncil,
  onPick,
}: {
  members: CouncilMember[];
  archetypeName: Map<string, string>;
  onEditCouncil: () => void;
  onPick: (q: string) => void;
}) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center pt-6 text-center sm:pt-14">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Users className="size-6" />
      </div>
      <h2 className="mt-4 text-2xl font-semibold">Put a question to your council</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Each member answers from its own perspective, reads the others, then the council writes one
        synthesis — with the disagreements left in.
      </p>

      <div className="mt-8 w-full rounded-xl border bg-card p-4 text-left">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-medium">Seated today</span>
          <Button variant="ghost" size="sm" onClick={onEditCouncil}>
            Edit council
          </Button>
        </div>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No member is switched on. Open the council to add one.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {members.map((m, i) => (
              <li
                key={m.id}
                className="flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2"
              >
                <span className={cn("size-2 shrink-0 rounded-full", SWATCH[i % SWATCH.length])} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.label}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {(m.archetypeId && archetypeName.get(m.archetypeId)) ??
                      "Archetype picked per question"}
                    {" · "}
                    {m.model}
                  </p>
                </div>
                {m.keySource === "none" && (
                  <Link
                    to="/provider-keys"
                    className="ml-auto shrink-0"
                    title={`No ${m.provider} key saved`}
                  >
                    <TriangleAlert className="size-4 text-warning" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
        {STARTERS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onPick(q)}
            className="rounded-lg border px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

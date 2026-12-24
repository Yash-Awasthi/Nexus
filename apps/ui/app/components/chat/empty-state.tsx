// SPDX-License-Identifier: Apache-2.0
import { TriangleAlert } from "lucide-react";
import { Link } from "react-router";

import { Button } from "~/components/ui/button";
import { type CouncilMember } from "~/lib/council";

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
    <div className="space-y-8 pt-2 sm:pt-8">
      <div className="space-y-2">
        <h2 className="text-2xl font-semibold">What do you want to ask?</h2>
        <p className="text-muted-foreground">
          Several models answer the same question. You get one final answer, and see where they
          disagree.
        </p>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3 border-b pb-2">
          <h3 className="font-semibold">Who will answer</h3>
          <Button variant="outline" size="sm" onClick={onEditCouncil}>
            Change models
          </Button>
        </div>
        {members.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">
            No model is switched on. Choose Change models to switch one on.
          </p>
        ) : (
          <ul className="divide-y">
            {members.map((m) => (
              <li key={m.id} className="flex min-w-0 items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.label}</span>
                  <span className="block truncate text-muted-foreground">
                    {(m.archetypeId && archetypeName.get(m.archetypeId)) ??
                      "Role picked for each question"}
                  </span>
                </span>
                {m.keySource === "none" ? (
                  <Link
                    to="/provider-keys"
                    className="flex shrink-0 items-center gap-1.5 text-primary hover:underline"
                  >
                    <TriangleAlert className="size-4 text-warning" aria-hidden="true" /> Add a key
                  </Link>
                ) : (
                  <span className="max-w-1/2 shrink-0 truncate text-muted-foreground">
                    {m.model}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="border-b pb-2 font-semibold">Or start from an example</h3>
        <ul className="divide-y">
          {STARTERS.map((q) => (
            <li key={q}>
              <button
                type="button"
                onClick={() => onPick(q)}
                className="w-full rounded-sm py-2.5 text-left text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {q}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

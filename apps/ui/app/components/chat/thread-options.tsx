// SPDX-License-Identifier: Apache-2.0
import { EyeOff, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";

interface Rule {
  id: string;
  pattern: string;
}
interface Domain {
  id: string;
  name: string;
  description: string;
}

export function ThreadOptions({
  threadId,
  open,
  onOpenChange,
}: {
  threadId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [draft, setDraft] = useState("");
  const [domains, setDomains] = useState<Domain[]>([]);
  const [domain, setDomain] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void fetch(`/api/negation/${threadId}`)
      .then((r) => (r.ok ? r.json() : { rules: [] }))
      .then((d: { rules?: Rule[] }) => setRules(d.rules ?? []));
    void fetch("/api/specialisation/domains")
      .then((r) => (r.ok ? r.json() : { domains: [] }))
      .then((d: { domains?: Domain[] }) => setDomains(d.domains ?? []));
    void fetch(`/api/specialisation/thread/${threadId}`)
      .then((r) => (r.ok ? r.json() : { domain: null }))
      .then((d: { domain?: string | null }) => setDomain(d.domain ?? null));
  }, [open, threadId]);

  const addRule = async () => {
    const pattern = draft.trim();
    if (!pattern) return;
    const res = await fetch("/api/negation/add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ convId: threadId, patterns: [{ pattern }] }),
    });
    if (res.ok) {
      setRules(((await res.json()) as { rules: Rule[] }).rules);
      setDraft("");
    }
  };

  const removeRule = async (id: string) => {
    await fetch(`/api/negation/${threadId}/${id}`, { method: "DELETE" });
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const chooseDomain = async (id: string) => {
    setError(null);
    if (!id) {
      await fetch(`/api/specialisation/thread/${threadId}`, { method: "DELETE" });
      setDomain(null);
      return;
    }
    const res = await fetch("/api/specialisation/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain: id, sessionId: threadId }),
    });
    if (res.ok) setDomain(id);
    else
      setError(
        ((await res.json()) as { error?: string }).error ??
          "The focus could not be saved. Try again.",
      );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Focus and limits</SheetTitle>
        </SheetHeader>
        <div className="space-y-8 px-4 pb-6">
          <section className="space-y-2">
            <h3 className="text-sm font-medium">Focus</h3>
            <p className="text-xs text-muted-foreground">
              Every model answers with this subject in mind for the rest of this conversation.
            </p>
            <select
              value={domain ?? ""}
              onChange={(e) => void chooseDomain(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">None</option>
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} — {d.description}
                </option>
              ))}
            </select>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-medium">Never suggest</h3>
            <p className="text-xs text-muted-foreground">
              Things the models must leave out of this conversation, like “paid tools” or “changing
              the database”.
            </p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void addRule();
              }}
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="For example: paid tools"
                aria-label="Never suggest"
              />
              <Button type="submit" variant="secondary" disabled={!draft.trim()}>
                Add
              </Button>
            </form>
            {rules.length === 0 ? (
              <p className="py-2 text-xs text-muted-foreground">Nothing is ruled out yet.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {rules.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <EyeOff className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="flex-1">{r.pattern}</span>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${r.pattern}`}
                      onClick={() => void removeRule(r.id)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

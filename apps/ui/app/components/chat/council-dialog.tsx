// SPDX-License-Identifier: Apache-2.0
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import { Field } from "~/components/chat/field";
import { type ArchetypeOption, SWATCH } from "~/components/chat/types";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { useModelIds } from "~/hooks/use-model-ids";
import { API_PROVIDERS, newMember, type CouncilMember } from "~/lib/council";
import { hostCan, hostInvoke } from "~/lib/host";
import { cn } from "~/lib/utils";

interface LinkedAccount {
  providerId: string;
  displayName: string;
  driverProvider: string | null;
}
interface LinkableProvider {
  id: string;
  displayName: string;
  supported: boolean;
}

export interface MemberCheck {
  index: number;
  provider: string;
  model: string;
  status: string;
  availableModels?: string[];
}

export function checkMessage(v: MemberCheck): string | null {
  if (v.status === "no_key") return `No key for ${v.provider}. Add one under Models & keys.`;
  if (v.status === "missing_model") return "Choose a model.";
  if (v.status === "unreachable") return `Could not reach ${v.provider} to check the model.`;
  if (v.status !== "missing") return null;
  const hint = v.availableModels?.slice(0, 3).join(", ");
  return `${v.model} is not available on this key.${hint ? ` Try ${hint}.` : ""}`;
}

export function CouncilDialog({
  open,
  onOpenChange,
  council,
  archetypes,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  council: CouncilMember[];
  archetypes: ArchetypeOption[];
  /** Saves, then resolves to a warning per member id that will not run as configured. */
  onSave: (c: CouncilMember[]) => Promise<Record<string, string>>;
}) {
  const [draft, setDraft] = useState<CouncilMember[]>(council);
  const [linked, setLinked] = useState<LinkedAccount[]>([]);
  const [linkable, setLinkable] = useState<LinkableProvider[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const modelIds = useModelIds();

  useEffect(() => {
    if (open) setChecks({});
  }, [open]);

  const save = async () => {
    setSaving(true);
    const found = await onSave(draft).finally(() => setSaving(false));
    setChecks(found);
    if (Object.keys(found).length === 0) onOpenChange(false);
  };

  useEffect(() => {
    if (!open) return;
    setDraft(council.map((m) => ({ ...m })));
    void Promise.all([
      fetch("/api/v1/llm-oauth/status").then((r) => (r.ok ? r.json() : {})),
      fetch("/api/v1/llm-oauth/providers").then((r) => (r.ok ? r.json() : {})),
    ])
      .then(([s, c]: [{ linked?: LinkedAccount[] }, { providers?: LinkableProvider[] }]) => {
        setLinked(s.linked ?? []);
        setLinkable((c.providers ?? []).filter((p) => p.supported));
      })
      .catch(() => undefined);
  }, [open, council]);

  const update = (id: string, patch: Partial<CouncilMember>) => {
    setDraft((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    setChecks(({ [id]: _, ...rest }) => rest);
  };

  const link = async (id: string) => {
    setBusy(id);
    try {
      if (hostCan("providerSignIn")) {
        await hostInvoke("providerSignIn", "connectProvider", id);
        const s = (await fetch("/api/v1/llm-oauth/status").then((r) => r.json())) as {
          linked?: LinkedAccount[];
        };
        setLinked(s.linked ?? []);
      } else {
        const res = await fetch(`/api/v1/llm-oauth/${id}/start`, { method: "POST" });
        const body = (await res.json()) as { authUrl?: string };
        if (body.authUrl) window.location.assign(body.authUrl);
      }
    } finally {
      setBusy(null);
    }
  };

  const unlink = async (id: string) => {
    setBusy(id);
    await fetch(`/api/v1/llm-oauth/${id}/revoke`, { method: "POST" }).catch(() => undefined);
    setLinked((prev) => prev.filter((a) => a.providerId !== id));
    setBusy(null);
  };

  const linkedIds = new Set(linked.map((a) => a.providerId));
  const accounts = [
    ...linked.map((a) => ({ id: a.providerId, name: a.displayName, linked: true })),
    ...linkable
      .filter((p) => !linkedIds.has(p.id))
      .map((p) => ({ id: p.id, name: p.displayName, linked: false })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Council</DialogTitle>
          <DialogDescription>
            Who sits on the council, which model each one runs and which archetype it speaks as.
            Keys live under{" "}
            <Link to="/provider-keys" className="text-primary hover:underline">
              Models &amp; keys
            </Link>
            .
          </DialogDescription>
        </DialogHeader>

        <datalist id="council-models">
          {modelIds.map((id) => (
            <option key={id} value={id.includes("/") ? id.slice(id.indexOf("/") + 1) : id} />
          ))}
        </datalist>

        <ul className="space-y-3">
          {draft.map((m, i) => (
            <li
              key={m.id}
              className={cn("rounded-lg border p-3", !m.enabled && "bg-muted/40 opacity-70")}
            >
              <div className="flex items-center gap-2">
                <span className={cn("size-2.5 shrink-0 rounded-full", SWATCH[i % SWATCH.length])} />
                <Input
                  value={m.label}
                  onChange={(e) => update(m.id, { label: e.target.value })}
                  aria-label="Member name"
                  className="h-8 max-w-48 font-medium"
                />
                {m.keySource === "none" && (
                  <Badge variant="outline" className="border-warning/50 text-warning">
                    No key
                  </Badge>
                )}
                <div className="ml-auto flex items-center gap-2">
                  <Switch
                    checked={m.enabled}
                    onCheckedChange={(v) => update(m.id, { enabled: v })}
                    aria-label={`${m.label} seated`}
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${m.label}`}
                    onClick={() => setDraft((prev) => prev.filter((x) => x.id !== m.id))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <Field label="Archetype">
                  <select
                    value={m.archetypeId ?? ""}
                    onChange={(e) => update(m.id, { archetypeId: e.target.value || undefined })}
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="">Auto — fits the question</option>
                    {archetypes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.builtin === false ? " (yours)" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Provider">
                  <select
                    value={m.provider}
                    onChange={(e) => {
                      const p = API_PROVIDERS.find((x) => x.id === e.target.value);
                      update(m.id, {
                        provider: e.target.value,
                        model: p?.defaultModel ?? m.model,
                        baseUrl: p?.defaultBaseUrl ?? m.baseUrl,
                        keySource: undefined,
                      });
                    }}
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                  >
                    {!API_PROVIDERS.some((p) => p.id === m.provider) && (
                      <option value={m.provider}>{m.provider}</option>
                    )}
                    {API_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Model">
                  <Input
                    value={m.model}
                    list="council-models"
                    onChange={(e) => update(m.id, { model: e.target.value })}
                  />
                </Field>
                {(m.provider === "ollama" || m.provider === "custom") && (
                  <Field label="Base URL" className="sm:col-span-3">
                    <Input
                      value={m.baseUrl}
                      onChange={(e) => update(m.id, { baseUrl: e.target.value })}
                    />
                  </Field>
                )}
              </div>
              {checks[m.id] && (
                <p className="mt-2 text-xs text-warning" role="alert">
                  {checks[m.id]}
                </p>
              )}
            </li>
          ))}
        </ul>

        <Button
          variant="outline"
          className="w-full border-dashed"
          onClick={() => setDraft((prev) => [...prev, newMember()])}
        >
          <Plus /> Add member
        </Button>

        {accounts.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-medium">Linked accounts</p>
            <p className="text-xs text-muted-foreground">
              Stream through a cloud account instead of an API key.
            </p>
            {accounts.map((a) => (
              <div key={a.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="text-sm">{a.name}</span>
                {a.linked && <Badge variant="secondary">Linked</Badge>}
                <Button
                  variant={a.linked ? "ghost" : "outline"}
                  size="sm"
                  className="ml-auto"
                  disabled={busy === a.id}
                  onClick={() => void (a.linked ? unlink(a.id) : link(a.id))}
                >
                  {a.linked ? "Unlink" : "Link"}
                </Button>
              </div>
            ))}
          </div>
        )}

        {Object.keys(checks).length > 0 && (
          <p className="text-sm text-muted-foreground" role="status">
            Saved. The flagged members will fail until you fix them.
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {Object.keys(checks).length > 0 ? "Close" : "Cancel"}
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            Save council
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

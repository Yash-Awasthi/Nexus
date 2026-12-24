// SPDX-License-Identifier: Apache-2.0
/**
 * MCP Servers — per-user Model Context Protocol server registry.
 *
 * The server's API key is encrypted at rest by the backend and never returned
 * after creation; this page only shows the masked prefix. "Test connection"
 * makes a live outbound call server-side (SSRF-guarded, socket-pinned) and
 * persists the resulting health + tool list.
 *
 * API (all auth'd via authFetch):
 *   GET    /api/v1/mcp/servers          — list (no secrets)
 *   POST   /api/v1/mcp/servers          — create { name, endpoint, transportType, apiKey?, description? }
 *   PUT    /api/v1/mcp/servers/:id       — update (empty apiKey keeps the stored one)
 *   DELETE /api/v1/mcp/servers/:id       — soft-delete
 *   POST   /api/v1/mcp/servers/:id/test  — live connection test (http transport only)
 */
import { Plus, Trash2, Loader2, CheckCircle2, Pencil, Plug } from "lucide-react";
import { useState, useEffect, useCallback } from "react";

import { OpenApiTools } from "~/components/OpenApiTools";
import { useConfirm } from "~/components/confirm";
import { Page, PageHeader } from "~/components/page";
import { PageError } from "~/components/states";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { authFetch } from "~/lib/api";

const TRANSPORTS = ["http", "stdio"] as const;
type Transport = (typeof TRANSPORTS)[number];

interface McpServer {
  id: string;
  name: string;
  description?: string | null;
  transportType: Transport;
  endpoint: string;
  /** stdio only: the argv after the executable, and the child's environment. */
  config?: { args?: string[]; env?: Record<string, string> } | null;
  keyPrefix?: string | null;
  tools?: string[] | null;
  status?: string | null;
  enabled?: boolean;
  createdAt: string;
  lastHealthCheckAt?: string | null;
}

interface TestResult {
  ok: boolean;
  tools?: string[];
  message?: string;
}

const statusColor = (s?: string | null): string => {
  switch (s) {
    case "active":
      return "bg-success/10 text-success ";
    case "error":
      return "bg-destructive/15 text-destructive";
    default:
      return "bg-muted text-muted-foreground";
  }
};

export default function McpServersPage() {
  const [confirm, confirmDialog] = useConfirm();
  const [servers, setServers] = useState<McpServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [transportType, setTransportType] = useState<Transport>("http");
  const [endpoint, setEndpoint] = useState("");
  const [apiKey, setApiKey] = useState("");
  // stdio servers take their configuration as text so the dialog stays two fields, not a form.
  const [argsText, setArgsText] = useState("");
  const [envText, setEnvText] = useState("");
  const [saving, setSaving] = useState(false);

  // Per-server test state.
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});

  const canSave = name.trim().length > 0 && endpoint.trim().length > 0;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/v1/mcp/servers");
      if (res.status === 401) throw new Error("Sign in to see your connected tools.");
      if (!res.ok) throw new Error(`The list could not be loaded (${res.status}). Try again.`);
      const data = (await res.json()) as { servers: McpServer[] };
      setServers(data.servers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The list could not be loaded. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setTransportType("http");
    setEndpoint("");
    setApiKey("");
    setArgsText("");
    setEnvText("");
    setDialogOpen(true);
  };

  const openEdit = (s: McpServer) => {
    setEditingId(s.id);
    setName(s.name);
    setDescription(s.description ?? "");
    setTransportType(s.transportType);
    setEndpoint(s.endpoint);
    setApiKey("");
    setArgsText((s.config?.args ?? []).join("\n"));
    setEnvText(
      Object.entries(s.config?.env ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join("\n"),
    );
    setDialogOpen(true);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      // "KEY=value" per line; values may contain '='. Blank lines and lines without '=' are ignored.
      const env: Record<string, string> = {};
      for (const line of envText.split("\n")) {
        const trimmed = line.trim();
        const at = trimmed.indexOf("=");
        if (at > 0) env[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
      }
      const args = argsText
        .split("\n")
        .map((a) => a.trim())
        .filter(Boolean);
      const config =
        transportType === "stdio"
          ? {
              ...(args.length > 0 ? { args } : {}),
              ...(Object.keys(env).length > 0 ? { env } : {}),
            }
          : undefined;
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        transportType,
        endpoint: endpoint.trim(),
        // Empty key on edit keeps the stored one; on create it stays unset.
        apiKey: apiKey.trim() || undefined,
        ...(config ? { config } : {}),
      };
      const res = editingId
        ? await authFetch(`/api/v1/mcp/servers/${editingId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await authFetch("/api/v1/mcp/servers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
      if (res.status === 503)
        throw new Error(
          "This server cannot store keys yet. Ask the person who runs it to set an encryption key.",
        );
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error ?? `The tool could not be saved (${res.status}). Try again.`);
      }
      setSuccess(editingId ? `Updated ${name.trim()}.` : `Added ${name.trim()}.`);
      setDialogOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The tool could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s: { id: string; name: string }) => {
    const { id } = s;
    const ok = await confirm({
      title: `Remove ${s.name}?`,
      body: "Your agents can no longer use it. You can connect it again later.",
      action: "Remove",
    });
    if (!ok) return;
    setError("");
    try {
      const res = await authFetch(`/api/v1/mcp/servers/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`The tool could not be removed (${res.status}). Try again.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The tool could not be removed. Try again.");
    }
  };

  const test = async (id: string) => {
    setTesting((t) => ({ ...t, [id]: true }));
    setTestResults((r) => {
      const next = { ...r };
      delete next[id];
      return next;
    });
    try {
      const res = await authFetch(`/api/v1/mcp/servers/${id}/test`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        tools?: string[];
        message?: string;
        error?: string;
      };
      setTestResults((r) => ({
        ...r,
        [id]: {
          ok: res.ok && body.ok !== false,
          tools: body.tools,
          message: body.message ?? body.error,
        },
      }));
      // Refresh so the persisted status badge reflects the test outcome.
      await load();
    } catch (err) {
      setTestResults((r) => ({
        ...r,
        [id]: {
          ok: false,
          message: err instanceof Error ? err.message : "The test did not work. Try again.",
        },
      }));
    } finally {
      setTesting((t) => ({ ...t, [id]: false }));
    }
  };

  return (
    <Page width="narrow">
      {confirmDialog}
      <PageHeader
        title="Connected tools (MCP)"
        description="Tools from other programs that your agents can use. Keys are stored encrypted."
        actions={
          <Button onClick={openCreate}>
            <Plus /> Connect a tool
          </Button>
        }
      />

      {error && !dialogOpen && (
        <PageError
          title="Your connected tools could not be loaded"
          message={error}
          onRetry={() => void load()}
        />
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      ) : servers.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No tools connected yet. Add one, and your agents can use it.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {servers.map((s) => {
            const result = testResults[s.id];
            return (
              <Card key={s.id}>
                <CardHeader className="flex flex-row items-start justify-between space-y-0 py-4">
                  <div className="min-w-0 space-y-0.5">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <span className="truncate">{s.name}</span>
                      <Badge variant="outline" className="shrink-0">
                        {s.transportType}
                      </Badge>
                      {s.status && (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${statusColor(s.status)}`}
                        >
                          {s.status}
                        </span>
                      )}
                    </CardTitle>
                    <CardDescription className="truncate">
                      {s.endpoint}
                      {s.keyPrefix ? ` · ${s.keyPrefix}…` : ""}
                      {s.tools && s.tools.length > 0 ? ` · ${s.tools.length} tools` : ""}
                    </CardDescription>
                    {s.description && (
                      <p className="text-xs text-muted-foreground">{s.description}</p>
                    )}
                    {result && (
                      <p className={`text-xs ${result.ok ? "text-success " : "text-destructive"}`}>
                        {result.ok
                          ? `Connected · ${result.tools?.length ?? 0} tools${
                              result.tools && result.tools.length > 0
                                ? ` (${result.tools.slice(0, 5).join(", ")}${result.tools.length > 5 ? "…" : ""})`
                                : ""
                            }`
                          : `Not connected: ${result.message ?? "the address did not answer"}`}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => test(s.id)}
                      disabled={testing[s.id]}
                      aria-label={`Test ${s.name}`}
                      title="Test connection"
                    >
                      {testing[s.id] ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Plug className="size-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(s)}
                      aria-label={`Edit ${s.name}`}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void remove(s)}
                      aria-label={`Delete ${s.name}`}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit connected tool" : "Connect a tool"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="mcp-name">Name</Label>
              <Input
                id="mcp-name"
                placeholder="For example: github"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>How to connect</Label>
              <Select value={transportType} onValueChange={(t) => setTransportType(t as Transport)}>
                <SelectTrigger aria-label="How to connect">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRANSPORTS.map((t) => (
                    <SelectItem key={t} value={t} className="">
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mcp-endpoint">
                {transportType === "stdio" ? "Command" : "Address"}
              </Label>
              <Input
                id="mcp-endpoint"
                placeholder={transportType === "stdio" ? "ob" : "https://mcp.example.com/mcp"}
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                autoComplete="off"
              />
              {transportType === "stdio" && (
                <p className="text-xs text-muted-foreground">
                  The program to start on this machine. Desktop app only.
                </p>
              )}
            </div>
            {transportType === "stdio" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="mcp-args">Arguments (one per line, optional)</Label>
                  <Textarea
                    id="mcp-args"
                    placeholder={"mcp\n--channel=nexus"}
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mcp-env">Environment (KEY=value per line, optional)</Label>
                  <Textarea
                    id="mcp-env"
                    placeholder="OB_URL=http://127.0.0.1:4100"
                    value={envText}
                    onChange={(e) => setEnvText(e.target.value)}
                    rows={2}
                  />
                </div>
              </>
            )}
            <div className={transportType === "stdio" ? "hidden" : "space-y-1.5"}>
              <Label htmlFor="mcp-key">
                API key {editingId ? "(leave blank to keep current)" : "(optional)"}
              </Label>
              <Input
                id="mcp-key"
                type="password"
                placeholder="••••••••"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mcp-desc">Description (optional)</Label>
              <Textarea
                id="mcp-desc"
                placeholder="What is it for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving || !canSave}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              {editingId ? "Save changes" : "Connect a tool"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OpenApiTools />
    </Page>
  );
}

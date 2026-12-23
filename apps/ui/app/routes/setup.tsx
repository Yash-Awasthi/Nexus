// SPDX-License-Identifier: Apache-2.0
/**
 * First run, right after sign-up: the one thing a new account needs before it can ask, an API key.
 * An account whose models already work (a local install with its own key or Ollama) skips this page.
 */
import { ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";

import type { Route } from "./+types/setup";

import { Notice } from "~/components/auth-shell";
import { NexusMark } from "~/components/brand";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { canAnswer, syncCouncilFromServer } from "~/lib/council";
import { cn } from "~/lib/utils";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Add an API key · Nexus" }];
}

const FREE = [
  { id: "groq", name: "Groq", url: "https://console.groq.com/keys" },
  { id: "gemini", name: "Google Gemini", url: "https://aistudio.google.com/apikey" },
  { id: "mistral", name: "Mistral", url: "https://console.mistral.ai/api-keys" },
];

export default function SetupPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [provider, setProvider] = useState(FREE[0]!);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const done = () => {
    localStorage.setItem("nexus_setup_done", "1");
    navigate("/dashboard", { replace: true });
  };

  useEffect(() => {
    void syncCouncilFromServer().then((members) => (canAnswer(members) ? done() : setReady(true)));
  }, []);

  const save = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setError("");
    if (key.trim().length < 8) {
      setError("That key is too short. Copy the whole key and paste it here.");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/user/provider-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: provider.id, apiKey: key.trim() }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) return done();
    const body = (await res?.json().catch(() => ({}))) as { message?: string } | undefined;
    setError(
      !res
        ? "Nexus could not reach the server. Check your connection and try again."
        : res.status === 503
          ? "This server cannot store keys yet. Ask its admin to set NEXUS_SECRETS_KEY."
          : (body?.message ?? "The key was not saved. Try again."),
    );
  };

  if (!ready)
    return (
      <div role="status" className="flex min-h-svh items-center justify-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" /> Checking which models you can use…
      </div>
    );

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-8 flex items-center gap-2">
        <NexusMark className="size-7" />
        <span className="font-semibold tracking-tight">Nexus</span>
      </div>
      <h1 className="text-2xl font-semibold">Add an API key</h1>
      <p className="mt-2 text-muted-foreground">
        Nexus asks AI models with your own key. These three providers have a free plan.
      </p>
      <form onSubmit={save} className="mt-6 space-y-5">
        <div role="radiogroup" aria-label="Provider" className="grid gap-2 sm:grid-cols-3">
          {FREE.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={provider.id === p.id}
              onClick={() => setProvider(p)}
              className={cn(
                "rounded-md border px-3 py-2.5 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                provider.id === p.id && "border-primary bg-accent",
              )}
            >
              {p.name}
            </button>
          ))}
        </div>
        <p className="text-sm">
          <a
            href={provider.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            Get a {provider.name} key <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>{" "}
          <span className="text-muted-foreground">It opens in a new tab.</span>
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="api-key">{provider.name} API key</Label>
          <Input
            id="api-key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="h-10"
          />
          <p className="text-sm text-muted-foreground">
            Stored encrypted. Nobody can read it back, including you.
          </p>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="lg" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />} Save key and continue
          </Button>
          <Button type="button" size="lg" variant="ghost" onClick={done}>
            Skip for now
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Using another provider?{" "}
          <Link
            to="/provider-keys"
            onClick={() => localStorage.setItem("nexus_setup_done", "1")}
            className="text-primary hover:underline"
          >
            See all providers
          </Link>
        </p>
      </form>
    </main>
  );
}

// SPDX-License-Identifier: Apache-2.0
import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import type { Route } from "./+types/settings";

import { Page, PageHeader, Section, SettingRow } from "~/components/page";
import { PageError } from "~/components/states";
import { Switch } from "~/components/ui/switch";
import { ACCENTS, useTheme } from "~/context/ThemeContext";
import { cn } from "~/lib/utils";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Preferences · Nexus" }];
}

interface Prefs {
  autoCouncil: boolean;
  debateRound: boolean;
  coldValidator: boolean;
  peerRanking: boolean;
  deliberationMode: string;
  verbosityLevel: string;
  dissent: string;
  piiDetection: boolean;
  autoAnonymize: boolean;
  blockProfanity: boolean;
  blockAdultContent: boolean;
}

const DEFAULTS: Prefs = {
  autoCouncil: true,
  debateRound: true,
  coldValidator: false,
  peerRanking: false,
  deliberationMode: "standard",
  verbosityLevel: "standard",
  dissent: "off",
  piiDetection: true,
  autoAnonymize: false,
  blockProfanity: false,
  blockAdultContent: false,
};

const MODES = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Same as device", icon: Monitor },
] as const;

const SELECT =
  "h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

export default function SettingsPage() {
  const { mode, setMode, accent, setAccent } = useTheme();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // A failed load must say so. It used to fall back to DEFAULTS silently, which showed a person's
  // preferences switched off and invited them to "fix" settings that were never broken.
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    void fetch("/api/settings/preferences")
      .then((r) =>
        r.ok
          ? (r.json() as Promise<Partial<Prefs>>)
          : Promise.reject(new Error(r.statusText || `HTTP ${r.status}`)),
      )
      .then((p) => {
        if (!cancelled) setPrefs({ ...DEFAULTS, ...p });
      })
      .catch((e: Error) => {
        if (!cancelled) setLoadError(e.message || "The preferences could not be read.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    void fetch("/api/settings/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: value }),
    }).then((r) => {
      if (!r.ok) return;
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    });
  };

  const toggle = (key: keyof Prefs) => (
    <Switch id={key} checked={Boolean(prefs[key])} onCheckedChange={(v) => set(key, v as never)} />
  );

  return (
    <Page width="narrow">
      <PageHeader
        title="Preferences"
        description={
          <>
            How Nexus looks and how models answer you. Choose which models answer in{" "}
            <Link to="/chat" className="text-primary hover:underline">
              Chat
            </Link>
            .
          </>
        }
        actions={
          <span
            className={cn(
              "text-xs text-muted-foreground transition-opacity",
              saved ? "opacity-100" : "opacity-0",
            )}
            aria-live="polite"
          >
            Saved
          </span>
        }
      />

      <Section title="Theme" description="Kept in this browser.">
        <Choices
          legend="Brightness"
          options={MODES}
          value={mode}
          onPick={setMode}
          icon={(o) => <o.icon className="size-4" />}
        />
        <Choices
          legend="Colour"
          options={ACCENTS}
          value={accent}
          onPick={setAccent}
          icon={(o) => <span data-accent={o.id} className="size-4 rounded-full accent-swatch" />}
        />
      </Section>

      {loadError && (
        <PageError
          title="Your preferences could not be loaded"
          message={loadError}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      )}

      <Section title="Answers">
        <SettingRow
          label="Pick a role for each model"
          description="Models with no role of their own get the one that fits the question."
          htmlFor="autoCouncil"
        >
          {toggle("autoCouncil")}
        </SettingRow>
        <SettingRow
          label="Let models read each other's answers"
          description="They answer once, read the others, then improve. Better answers, but slower."
          htmlFor="debateRound"
        >
          {toggle("debateRound")}
        </SettingRow>
        <SettingRow
          label="Check the final answer for errors"
          description="One more model call looks for mistakes."
          htmlFor="coldValidator"
        >
          {toggle("coldValidator")}
        </SettingRow>
        <SettingRow
          label="Let models rank each other's answers"
          description="The final answer starts from the one they rank best. Names are hidden while they rank."
          htmlFor="peerRanking"
        >
          {toggle("peerRanking")}
        </SettingRow>
        <SettingRow label="How they answer" htmlFor="deliberationMode">
          <select
            id="deliberationMode"
            className={SELECT}
            value={prefs.deliberationMode}
            onChange={(e) => set("deliberationMode", e.target.value)}
          >
            <option value="standard">Standard</option>
            <option value="red_blue">For and against</option>
            <option value="socratic">Question the assumptions</option>
            <option value="hypothesis">Rival explanations</option>
            <option value="confidence">Show confidence</option>
          </select>
        </SettingRow>
        <SettingRow label="Answer length" htmlFor="verbosityLevel">
          <select
            id="verbosityLevel"
            className={SELECT}
            value={prefs.verbosityLevel}
            onChange={(e) => set("verbosityLevel", e.target.value)}
          >
            <option value="concise">Concise</option>
            <option value="standard">Balanced</option>
            <option value="detailed">Detailed</option>
            <option value="exhaustive">Very detailed</option>
          </select>
        </SettingRow>
      </Section>

      <Section title="Disagreement" description="Stops models from agreeing too easily.">
        <SettingRow
          label="Argue the other side"
          description="Every model argues against its answer before it settles."
          htmlFor="dissent"
        >
          <select
            id="dissent"
            className={SELECT}
            value={prefs.dissent}
            onChange={(e) => set("dissent", e.target.value)}
          >
            <option value="off">Off</option>
            <option value="gentle">Gentle</option>
            <option value="moderate">Moderate</option>
            <option value="strong">Strong</option>
          </select>
        </SettingRow>
      </Section>

      <Section
        title="Privacy and safety"
        description="Checked before your question is sent to any model."
      >
        <SettingRow
          label="Warn about personal details"
          description="Tells you when a question has an email, phone number, card number or API key in it."
          htmlFor="piiDetection"
        >
          {toggle("piiDetection")}
        </SettingRow>
        <SettingRow
          label="Remove personal details"
          description="Takes them out before sending."
          htmlFor="autoAnonymize"
        >
          {toggle("autoAnonymize")}
        </SettingRow>
        <SettingRow label="Hide swear words" htmlFor="blockProfanity">
          {toggle("blockProfanity")}
        </SettingRow>
        <SettingRow
          label="Block explicit content"
          description="Stops sexually explicit questions."
          htmlFor="blockAdultContent"
        >
          {toggle("blockAdultContent")}
        </SettingRow>
      </Section>
    </Page>
  );
}

/** One choice out of a few, as a row of buttons a screen reader hears as radio buttons. */
function Choices<O extends { id: string; label: string }>({
  legend,
  options,
  value,
  onPick,
  icon,
}: {
  legend: string;
  options: readonly O[];
  value: O["id"];
  onPick: (id: O["id"]) => void;
  icon: (option: O) => React.ReactNode;
}) {
  return (
    <fieldset className="py-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.id}
            className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted has-checked:border-primary has-checked:bg-accent has-checked:font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input
              type="radio"
              name={legend}
              className="sr-only"
              checked={o.id === value}
              onChange={() => onPick(o.id)}
            />
            {icon(o)}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

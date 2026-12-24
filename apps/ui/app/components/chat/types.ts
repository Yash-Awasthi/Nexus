// SPDX-License-Identifier: Apache-2.0
import { type MentionType } from "~/components/ContextPill";

export interface Mention {
  type: MentionType;
  label: string;
  value: string;
}

export interface MsgGroup {
  id: string;
  round: number;
  prompt: string;
  opinions: Record<string, string>;
  archetypes?: Record<string, string>;
  verdict: string;
  error: string;
  notice?: string;
  liveUrl?: string;
  done: boolean;
}

export interface Thread {
  id: string;
  title: string;
  updated_at: number;
  snippet?: string;
}

export interface ArchetypeOption {
  id: string;
  name: string;
  thinkingStyle?: string;
  builtin?: boolean;
}

export const MODES = [
  {
    id: "standard",
    label: "Standard",
    hint: "Members answer, then refine after reading each other",
  },
  { id: "red_blue", label: "Red vs blue", hint: "Half build the case, half attack it" },
  { id: "socratic", label: "Socratic", hint: "Question each assumption before concluding" },
  { id: "hypothesis", label: "Competing hypotheses", hint: "Weigh rival explanations on evidence" },
  { id: "confidence", label: "Confidence-scored", hint: "Every claim carries a confidence" },
] as const;

export const SWATCH = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"];

export function threadTitle(prompt: string) {
  return prompt.slice(0, 60).trim() + (prompt.length > 60 ? "…" : "");
}

export function exportMarkdown(groups: MsgGroup[], title: string): string {
  const lines = [`# ${title}`, ""];
  for (const g of groups) {
    lines.push(`## Round ${g.round}`, "", `> ${g.prompt}`, "");
    for (const [label, text] of Object.entries(g.opinions)) {
      const persona = g.archetypes?.[label];
      lines.push(`### ${label}${persona ? ` (${persona})` : ""}`, "", text, "");
    }
    if (g.verdict) lines.push("### Synthesis", "", g.verdict, "");
    lines.push("---", "");
  }
  return lines.join("\n");
}

export function download(filename: string, content: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function savePref(patch: Record<string, unknown>) {
  await fetch("/api/settings/preferences", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  }).catch(() => undefined);
}

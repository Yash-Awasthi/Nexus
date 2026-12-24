// SPDX-License-Identifier: Apache-2.0

export interface Skill {
  id: string;
  name: string;
  description: string;
  language: "Python" | "TypeScript" | "JavaScript";
  tags: string[];
  code: string;
}

export interface BackendSkill {
  id: string;
  name: string;
  description: string;
  code: string;
  language: string;
  version: string;
  parameters: Record<string, unknown>;
  createdAt: string;
}

interface MissionPhase {
  phase: string;
  iteration: number;
  note?: string;
  timestamp: string;
}

interface MissionReview {
  score: number;
  verdict: "accept" | "reject" | "unknown";
  issues: string[];
  suggestions: string[];
  unparsed?: boolean;
}

interface CompressReport {
  inputTokens: number;
  outputTokens: number;
  estimatedTokensSaved: number;
  savedRatio: number;
  keptSkills: { id: string; name: string; score: number }[];
  droppedSkills: { id: string; name: string; score: number }[];
  matchSource: "semantic" | "keyword";
}

export interface CompressResponse {
  composite: { name: string; description: string; code: string };
  report: CompressReport & {
    polished?: boolean;
    polishTokens?: { inputTokens: number; outputTokens: number };
    polishError?: string;
    polishServedBy?: string;
  };
  skill?: BackendSkill;
}

export interface MissionRecord {
  id: string;
  goal: string;
  status: "running" | "completed" | "failed" | "aborted";
  accepted: boolean;
  iteration: number;
  maxIterations: number;
  phases: MissionPhase[];
  actingSteps: number;
  spawnCount: number;
  lastReview?: MissionReview;
  memoryFrom?: { missionId: string; outcome: string };
  finalContent: string;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  error?: string;
  skills?: { id: string; name: string }[];
}

function normalizeLanguage(lang: string): Skill["language"] {
  const map: Record<string, Skill["language"]> = {
    python: "Python",
    typescript: "TypeScript",
    javascript: "JavaScript",
  };
  return map[lang.toLowerCase()] ?? "Python";
}

export function toSkill(b: BackendSkill): Skill {
  return {
    id: b.id,
    name: b.name,
    description: b.description,
    language: normalizeLanguage(b.language),
    tags: [],
    code: b.code,
  };
}

export const languageColors: Record<Skill["language"], string> = {
  Python: "text-primary border-primary/30 bg-primary/10",
  TypeScript: "text-primary border-primary/30 bg-primary/10",
  JavaScript: "text-warning border-warning/30 bg-warning/10",
};

export interface AddSkillForm {
  name: string;
  description: string;
  language: Skill["language"] | "";
  tags: string;
  code: string;
}

// SPDX-License-Identifier: Apache-2.0
/** The model providers this server holds its own keys for, and the members it can seat from them. */
import {
  AnthropicDriver,
  DeepSeekDriver,
  DriverRegistry,
  GeminiDriver,
  GroqDriver,
  MistralDriver,
  OllamaDriver,
  OpenAIDriver,
  OpenRouterDriver,
  type LlmDriver,
} from "@nexus/llm/drivers";
import type { FastifyRequest } from "fastify";

import { peerIsLoopback } from "./rate-limiter.ts";

let _registry: DriverRegistry | null = null;

export function serverRegistry(): DriverRegistry {
  if (_registry) return _registry;
  const reg = new DriverRegistry();
  const envDrivers: [string, string, (apiKey: string) => LlmDriver][] = [
    ["OPENAI_API_KEY", "openai", (apiKey) => new OpenAIDriver({ apiKey })],
    ["GROQ_API_KEY", "groq", (apiKey) => new GroqDriver({ apiKey })],
    ["ANTHROPIC_API_KEY", "anthropic", (apiKey) => new AnthropicDriver({ apiKey })],
    ["GEMINI_API_KEY", "gemini", (apiKey) => new GeminiDriver({ apiKey })],
    ["DEEPSEEK_API_KEY", "deepseek", (apiKey) => new DeepSeekDriver({ apiKey })],
    ["MISTRAL_API_KEY", "mistral", (apiKey) => new MistralDriver({ apiKey })],
    ["OPENROUTER_API_KEY", "openrouter", (apiKey) => new OpenRouterDriver({ apiKey })],
  ];
  // <NAME>S lists more keys for the same provider; each is its own chain entry (groq#2, …),
  // so a key that hits its rate limit is benched and the next key answers.
  for (const [envVar, id, make] of envDrivers) {
    const keys = [
      ...new Set(
        [process.env[envVar], ...(process.env[`${envVar}S`] ?? "").split(",")]
          .map((k) => k?.trim())
          .filter((k): k is string => !!k),
      ),
    ];
    keys.forEach((key, i) => reg.register(make(key), i === 0 ? id : `${id}#${i + 1}`));
  }
  // Local Ollama — always registered, no API credits required. Used as the
  // default when NEXUS_LLM_PROVIDER=ollama, and as the final fallback otherwise.
  reg.register(
    new OllamaDriver({
      baseUrl: process.env.OLLAMA_BASE_URL,
      model: process.env.NEXUS_DEFAULT_MODEL ?? "qwen2.5:7b",
    }),
  );
  _registry = reg;
  return reg;
}

/**
 * Whether this request comes from the machine Nexus runs on. Only then may the council spend the
 * server's own keys; on a hosted site every account brings its own.
 */
export const isLocalRequest = (request: FastifyRequest): boolean => peerIsLoopback(request);

export interface SeatedMember {
  label: string;
  provider: string;
  model: string;
}

const NAMES: Record<string, string> = {
  openai: "ChatGPT",
  groq: "Groq",
  anthropic: "Claude",
  gemini: "Gemini",
  deepseek: "DeepSeek",
  mistral: "Mistral",
  openrouter: "OpenRouter",
  ollama: "Ollama",
};
export const providerName = (id: string): string => NAMES[id] ?? id;

/** One provider answers twice, each time in its own role, so there is something to compare. */
export function seatAtLeastTwo(members: SeatedMember[]): SeatedMember[] {
  const [only] = members;
  if (!only || members.length > 1) return members;
  return [
    { ...only, label: `${only.label} A` },
    { ...only, label: `${only.label} B` },
  ];
}

/** Models a running Ollama has installed; none when it is not answering. */
async function installedOllamaModels(): Promise<string[]> {
  const base = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/+$/, "");
  const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(1500) }).catch(
    () => null,
  );
  if (!res?.ok) return [];
  const body = (await res.json().catch(() => ({}))) as { models?: { name?: string }[] };
  return (body.models ?? [])
    .map((m) => m.name ?? "")
    .filter((name) => name && !/embed|bge|minilm/i.test(name));
}

/** Members this server can answer with on its own: its keys first, then installed Ollama models. */
export async function serverCouncil(): Promise<SeatedMember[]> {
  const registry = serverRegistry();
  const keyed = registry
    .list()
    .filter((id) => id !== "ollama" && !id.includes("#"))
    .slice(0, 3)
    .flatMap((id) => {
      const model = registry.get(id)?.model;
      return model ? [{ label: providerName(id), provider: id, model }] : [];
    });
  if (keyed.length > 0) return seatAtLeastTwo(keyed);
  const local = (await installedOllamaModels())
    .slice(0, 3)
    .map((model) => ({ label: model.split(":")[0]!, provider: "ollama", model }));
  return seatAtLeastTwo(local);
}

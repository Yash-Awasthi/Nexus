// SPDX-License-Identifier: Apache-2.0
/** What a server can answer with on its own keys, and who may use them. */
import type { FastifyRequest } from "fastify";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

type Module = typeof import("../../src/lib/server-drivers.ts");

const KEYS = ["OPENAI", "GROQ", "ANTHROPIC", "GEMINI", "DEEPSEEK", "MISTRAL", "OPENROUTER"];

/** The registry is built once per process, so each case loads the module afresh. */
async function load(env: Record<string, string> = {}): Promise<Module> {
  vi.resetModules();
  for (const k of KEYS) {
    vi.stubEnv(`${k}_API_KEY`, env[`${k}_API_KEY`] ?? "");
    vi.stubEnv(`${k}_API_KEYS`, env[`${k}_API_KEYS`] ?? "");
  }
  return import("../../src/lib/server-drivers.ts");
}

const ollamaHas = (...names: string[]) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ models: names.map((name) => ({ name })) }))),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("serverCouncil", () => {
  it("seats one member for each provider the server has a key for", async () => {
    const { serverCouncil } = await load({ GROQ_API_KEY: "g", MISTRAL_API_KEY: "m" });
    const members = await serverCouncil();
    expect(members.map((m) => m.label)).toEqual(["Groq", "Mistral"]);
    expect(members.every((m) => m.model)).toBe(true);
  });

  it("counts a second key for one provider once, and asks that provider twice", async () => {
    const { serverCouncil, serverRegistry } = await load({
      GROQ_API_KEY: "g",
      GROQ_API_KEYS: "g,h",
    });
    expect(serverRegistry().list()).toContain("groq#2");
    expect((await serverCouncil()).map((m) => [m.label, m.provider])).toEqual([
      ["Groq A", "groq"],
      ["Groq B", "groq"],
    ]);
  });

  it("uses installed Ollama chat models when there is no key", async () => {
    ollamaHas("llama3.2:3b", "nomic-embed-text", "qwen2.5:7b");
    const { serverCouncil } = await load();
    expect((await serverCouncil()).map((m) => m.model)).toEqual(["llama3.2:3b", "qwen2.5:7b"]);
  });

  it("seats nobody when there is no key and Ollama does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("refused")));
    const { serverCouncil } = await load();
    expect(await serverCouncil()).toEqual([]);
  });
});

describe("isLocalRequest", () => {
  const from = (remoteAddress: string, headers = {}) =>
    ({ headers, socket: { remoteAddress } }) as unknown as FastifyRequest;

  it("trusts only a direct connection from this machine", async () => {
    const { isLocalRequest } = await load();
    expect(isLocalRequest(from("127.0.0.1"))).toBe(true);
    expect(isLocalRequest(from("203.0.113.9"))).toBe(false);
    // A proxy on this machine relays the public site's visitors.
    expect(isLocalRequest(from("127.0.0.1", { "x-forwarded-for": "203.0.113.9" }))).toBe(false);
  });
});

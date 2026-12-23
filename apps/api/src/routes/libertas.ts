// SPDX-License-Identifier: Apache-2.0
/**
 * Libertas — public, unauthenticated free-tier endpoint.
 *
 * "Libertas" (Latin: freedom) exposes a deliberately open window into the
 * Nexus platform to help developers evaluate the gateway without signing up.
 *
 * Routes (all public — no Authorization header required):
 *
 *   GET  /libertas              — platform capabilities + limits + status
 *   POST /libertas/complete     — rate-limited single-turn LLM completion
 *                                 Uses Groq (when GROQ_API_KEY set) or
 *                                 a simple echo stub for local dev.
 *
 * Rate limit:  5 requests per 60 s per client (request.ip, IPv6 by /64) and
 *              NEXUS_LIBERTAS_GLOBAL_PER_MIN (default 30) across all clients.
 *
 * Scope limits:
 *   - max_tokens capped at 512
 *   - single "user" message only (system prompt stripped, history stripped)
 *   - no streaming
 *   - temperature fixed at 0.7 (non-deterministic, not cached)
 *
 * Telemetry: each call is tracked as a "libertas.completion" hook event so
 * the AlertEngine and PostHog analytics can observe free-tier usage patterns.
 */

import { isIP } from "node:net";

import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";

import { globalHooks } from "../lib/hooks/index.ts";
import { countRequest } from "../lib/rate-limiter.ts";

// ── Constants ─────────────────────────────────────────────────────────────────

const LIBERTAS_RATE_LIMIT = 5; // requests
const LIBERTAS_WINDOW_MS = 60_000; // per 60 s
const LIBERTAS_MAX_TOKENS = 512; // hard cap
const LIBERTAS_TEMPERATURE = 0.7; // fixed
const LIBERTAS_KV_PREFIX = "libertas:rl"; // KV key namespace

const LIBERTAS_MAX_PROMPT_CHARS = 4_000;
/** Ceiling across every caller: rotating addresses must not multiply the spend. */
const globalPerMinute = (): number => Number(process.env.NEXUS_LIBERTAS_GLOBAL_PER_MIN) || 30;

/** The rate-limit identity: request.ip (which honours NEXUS_TRUST_PROXY), IPv6 by its /64. */
function clientKey(request: FastifyRequest): string {
  const ip = request.ip;
  if (isIP(ip) !== 6 || ip.toLowerCase().startsWith("::ffff:")) return ip;
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = ip.includes("::")
    ? [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right]
    : left;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

// ── Groq completion (free tier — no auth required for public endpoint) ────────

interface LlmMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

async function groqComplete(
  prompt: string,
  maxTokens: number,
): Promise<{ text: string; model: string; input_tokens: number; output_tokens: number }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    // Local dev / CI stub — echo back the prompt
    return {
      text: `[echo — set GROQ_API_KEY to enable real completions] ${prompt}`,
      model: "stub",
      input_tokens: 0,
      output_tokens: 0,
    };
  }

  const body = {
    model: "openai/gpt-oss-20b", // smallest+fastest Groq free model
    messages: [{ role: "user", content: prompt }] satisfies LlmMessage[],
    max_tokens: maxTokens,
    temperature: LIBERTAS_TEMPERATURE,
    stream: false,
  };

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => String(res.status));
    throw new Error(`Groq error: ${res.status} ${msg}`);
  }

  const data = (await res.json()) as {
    choices: { message: { content: string } }[];
    model: string;
    usage: { prompt_tokens: number; completion_tokens: number };
  };

  return {
    text: data.choices[0]?.message.content ?? "",
    model: data.model,
    input_tokens: data.usage.prompt_tokens,
    output_tokens: data.usage.completion_tokens,
  };
}

// ── Route plugin ──────────────────────────────────────────────────────────────

export async function libertasRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /libertas
   *
   * Public capability manifest — no auth, no rate limit.
   * Returns: rate limits, available models, endpoint list, platform status.
   */
  app.get("/libertas", async (_request, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    return reply.send({
      name: "Nexus Libertas — Free Tier",
      description: "Public, unauthenticated access to the Nexus gateway for evaluation.",
      endpoints: [
        { method: "GET", path: "/api/v1/libertas", description: "This manifest" },
        {
          method: "POST",
          path: "/api/v1/libertas/complete",
          description: "Single-turn LLM completion",
        },
      ],
      limits: {
        requests_per_minute: LIBERTAS_RATE_LIMIT,
        max_tokens: LIBERTAS_MAX_TOKENS,
        temperature: LIBERTAS_TEMPERATURE,
        streaming: false,
        system_prompts: false,
        history: false,
      },
      models: [
        {
          id: "libertas/fast",
          backend: "groq/openai/gpt-oss-20b",
          available: !!process.env.GROQ_API_KEY,
        },
      ],
      auth_required: false,
      upgrade_path:
        "Set X-Nexus-Api-Key header or use /api/v1/oauth/google to access the full platform.",
    });
  });

  /**
   * POST /libertas/complete
   *
   * Body:
   *   { prompt: string; max_tokens?: number }
   *
   * Enforces per-IP rate limit via shared KV.
   * Returns: { text, model, usage, remaining, reset_at }
   */
  app.post<{
    Body: { prompt: string; max_tokens?: number };
  }>("/libertas/complete", async (request: FastifyRequest, reply: FastifyReply) => {
    // ── Rate limit check ─────────────────────────────────────────────────────
    const kvKey = `${LIBERTAS_KV_PREFIX}:${clientKey(request)}`;
    // Counted atomically, and locally when the shared store is down: this spends the server's key.
    const overall = await countRequest(`${LIBERTAS_KV_PREFIX}:global`, LIBERTAS_WINDOW_MS);
    const current = await countRequest(kvKey, LIBERTAS_WINDOW_MS);

    if (overall > globalPerMinute() || current > LIBERTAS_RATE_LIMIT) {
      const retryAfterSec = Math.ceil(LIBERTAS_WINDOW_MS / 1000);
      return reply
        .code(429)
        .header("Retry-After", String(retryAfterSec))
        .header("X-RateLimit-Limit", String(LIBERTAS_RATE_LIMIT))
        .header("X-RateLimit-Remaining", "0")
        .send({
          error: "rate_limit_exceeded",
          message: `Free tier limit is ${LIBERTAS_RATE_LIMIT} req/min. Upgrade for higher limits.`,
          retryAfterSec,
        });
    }

    // ── Validate body ────────────────────────────────────────────────────────
    const body = request.body as { prompt?: string; max_tokens?: unknown };
    const prompt = (body?.prompt ?? "").trim();
    if (!prompt) {
      return reply.code(400).send({ error: "prompt is required" });
    }
    if (prompt.length > LIBERTAS_MAX_PROMPT_CHARS) {
      return reply
        .code(400)
        .send({ error: `prompt is limited to ${LIBERTAS_MAX_PROMPT_CHARS} characters` });
    }
    const requested = Math.floor(Number(body?.max_tokens ?? 256)) || 256;
    const maxTokens = Math.min(Math.max(requested, 1), LIBERTAS_MAX_TOKENS);

    // ── LLM call ─────────────────────────────────────────────────────────────
    const _start = Date.now();
    let result: Awaited<ReturnType<typeof groqComplete>>;
    try {
      result = await groqComplete(prompt, maxTokens);
    } catch (err) {
      return reply.code(502).send({
        error: "completion_failed",
        message: err instanceof Error ? err.message : "LLM unavailable",
      });
    }
    const latencyMs = Date.now() - _start;

    // Hook: task.after — notify observers
    globalHooks
      .emit("task.after", {
        taskId: `libertas-${_start}`,
        taskType: "libertas.completion",
        durationMs: latencyMs,
        result: { model: result.model, tokens: result.output_tokens },
      })
      .catch(() => {});

    const remaining = Math.max(0, LIBERTAS_RATE_LIMIT - current);

    reply.header("X-RateLimit-Limit", String(LIBERTAS_RATE_LIMIT));
    reply.header("X-RateLimit-Remaining", String(remaining));
    reply.header("Cache-Control", "private, no-store");

    return reply.code(200).send({
      text: result.text,
      model: result.model,
      usage: {
        input_tokens: result.input_tokens,
        output_tokens: result.output_tokens,
      },
      latencyMs,
      remaining,
      upgrade:
        remaining === 0
          ? "You have used all free-tier requests. Upgrade to remove limits."
          : undefined,
    });
  });
}

// SPDX-License-Identifier: Apache-2.0
/**
 * Scraping-MCP routes — expose ScrapingMcpServer tools over REST.
 *
 * GET    /scraping/tools            — list available scraping tools + schemas
 * GET    /scraping/sessions         — list active browser sessions
 * POST   /scraping/sessions         — open a new scraping session
 * DELETE /scraping/sessions/:id     — close a session
 * POST   /scraping/call             — generic tool call { tool, input }
 * POST   /scraping/fetch            — convenience: "get" tool
 * POST   /scraping/fetch-stealthy   — convenience: "fetch_stealthy" tool
 * POST   /scraping/screenshot       — convenience: "screenshot" tool
 * POST   /scraping/bulk             — convenience: "bulk_get" tool
 *
 * Backend: the stealth browser when Patchright or STEALTH_BROWSER_URL is
 * available; otherwise every call refuses rather than returning a made-up page.
 */

import { pinnedFetch } from "@nexus/agent-core/kernel";
import { createStealthBackend, isPatchrightAvailable } from "@nexus/stealth-browser";
import type { FastifyInstance, FastifyReply } from "fastify";

import { unsafeUrlReason } from "../lib/public-url.ts";
import {
  ScrapingMcpServer,
  SessionStore,
  type ScrapingBackend,
} from "../lib/scraping-mcp/index.ts";
import { requireAuth } from "../middleware/auth.ts";

// ── Backend factory ───────────────────────────────────────────────────────────

const NO_BROWSER =
  "No browser engine on this server: install Patchright or set STEALTH_BROWSER_URL.";

/** Every call fails with the reason, so no caller mistakes a missing browser for a page. */
const noBrowser: ScrapingBackend = {
  fetch: () => Promise.reject(new Error(NO_BROWSER)),
  fetchStealthy: () => Promise.reject(new Error(NO_BROWSER)),
  screenshot: () => Promise.reject(new Error(NO_BROWSER)),
};

/** The stealth browser when one is available, otherwise a backend that refuses. */
export async function buildScrapingBackend(poolSize: number): Promise<ScrapingBackend> {
  if (process.env.STEALTH_BROWSER_URL || (await isPatchrightAvailable()))
    return createStealthBackend({ poolSize, requestVia: pinnedFetch });
  return noBrowser;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseTextContent(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { text };
  }
}

// ── Route plugin ──────────────────────────────────────────────────────────────
// NOTE: SessionStore and ScrapingMcpServer are instantiated inside the plugin
// (async) so buildBackend() can resolve before they're constructed.

export async function scrapingMcpRoutes(app: FastifyInstance): Promise<void> {
  // Resolve backend once at plugin registration; auto-wire stealth when available
  const backend = await buildScrapingBackend(3);
  // The browser pool is shared; each account's sessions (and their cookies) are its own.
  const servers = new Map<string, ScrapingMcpServer>();
  const serverFor = (req: { nexusUserId?: string }): ScrapingMcpServer => {
    const id = req.nexusUserId ?? "local";
    let server = servers.get(id);
    if (!server) servers.set(id, (server = new ScrapingMcpServer(backend, new SessionStore())));
    return server;
  };

  /**
   * GET /scraping/tools
   * List all available MCP scraping tools with their input schemas.
   */
  app.get(
    "/scraping/tools",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      return reply.send({
        tools: serverFor(request)
          .listTools()
          .map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
      });
    },
  );

  /**
   * GET /scraping/sessions
   * List active browser sessions.
   */
  app.get(
    "/scraping/sessions",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const result = await serverFor(request).call("list_sessions", {});
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.send(data);
    },
  );

  /**
   * POST /scraping/sessions
   * Open a new browser scraping session.
   */
  app.post(
    "/scraping/sessions",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const result = await serverFor(request).call("open_session", {});
      if (result.isError) {
        const msg = result.content[0]?.type === "text" ? result.content[0].text : "Unknown error";
        return (reply as FastifyReply).code(500).send({ error: msg });
      }
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.code(201).send(data);
    },
  );

  /**
   * DELETE /scraping/sessions/:id
   * Close a scraping session.
   */
  app.delete<{ Params: { id: string } }>(
    "/scraping/sessions/:id",
    {
      schema: {
        response: { 200: { type: "object", additionalProperties: true }, 204: { type: "null" } },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const result = await serverFor(request).call("close_session", {
        sessionId: request.params.id,
      });
      if (result.isError) {
        const msg = result.content[0]?.type === "text" ? result.content[0].text : "Not found";
        return (reply as FastifyReply).code(404).send({ error: msg });
      }
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.send(data);
    },
  );

  /**
   * POST /scraping/call
   * Generic tool call.
   * Body: { tool: string, input?: Record<string, unknown> }
   */
  app.post<{ Body: { tool: string; input?: Record<string, unknown> } }>(
    "/scraping/call",
    { preHandler: requireAuth },
    async (request, reply) => {
      const target = request.body?.input?.url;
      const unsafe = target === undefined ? null : unsafeUrlReason(target);
      if (unsafe) return (reply as FastifyReply).code(400).send({ error: unsafe });
      const { tool, input = {} } = request.body;
      if (!tool) return (reply as FastifyReply).code(400).send({ error: "tool is required" });

      const result = await serverFor(request).call(tool, input);
      return reply.code(result.isError ? 422 : 200).send({
        isError: result.isError,
        content: result.content,
      });
    },
  );

  /**
   * POST /scraping/fetch
   * Fetch a URL (standard HTTP).
   * Body: { url: string, sessionId?: string }
   */
  app.post<{ Body: { url: string; sessionId?: string } }>(
    "/scraping/fetch",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const unsafe = unsafeUrlReason(request.body?.url);
      if (unsafe) return (reply as FastifyReply).code(400).send({ error: unsafe });
      const result = await serverFor(request).call("get", request.body);
      if (result.isError) {
        const msg = result.content[0]?.type === "text" ? result.content[0].text : "Fetch failed";
        return (reply as FastifyReply).code(422).send({ error: msg });
      }
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.send(data);
    },
  );

  /**
   * POST /scraping/fetch-stealthy
   * Fetch a URL using stealth mode (Cloudflare bypass, fingerprint spoofing).
   * Body: { url: string, sessionId?: string }
   */
  app.post<{ Body: { url: string; sessionId?: string } }>(
    "/scraping/fetch-stealthy",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const unsafe = unsafeUrlReason(request.body?.url);
      if (unsafe) return (reply as FastifyReply).code(400).send({ error: unsafe });
      const result = await serverFor(request).call("fetch_stealthy", request.body);
      if (result.isError) {
        const msg =
          result.content[0]?.type === "text" ? result.content[0].text : "Stealth fetch failed";
        return (reply as FastifyReply).code(422).send({ error: msg });
      }
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.send(data);
    },
  );

  /**
   * POST /scraping/screenshot
   * Take a screenshot of a URL.
   * Body: { url: string, sessionId?: string }
   */
  app.post<{ Body: { url: string; sessionId?: string } }>(
    "/scraping/screenshot",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const unsafe = unsafeUrlReason(request.body?.url);
      if (unsafe) return (reply as FastifyReply).code(400).send({ error: unsafe });
      const result = await serverFor(request).call("screenshot", request.body);
      if (result.isError) {
        const msg =
          result.content[0]?.type === "text" ? result.content[0].text : "Screenshot failed";
        return (reply as FastifyReply).code(422).send({ error: msg });
      }
      const img = result.content.find((c) => c.type === "image");
      return reply.send({
        url: request.body.url,
        data: img?.type === "image" ? img.data : undefined,
        mimeType: img?.type === "image" ? img.mimeType : undefined,
      });
    },
  );

  /**
   * POST /scraping/bulk
   * Fetch multiple URLs in parallel.
   * Body: { urls: string[], sessionId?: string }
   */
  app.post<{ Body: { urls: string[]; sessionId?: string } }>(
    "/scraping/bulk",
    {
      schema: {
        response: {
          200: { type: "object", additionalProperties: true },
          201: { type: "object", additionalProperties: true },
        },
      },
      preHandler: requireAuth,
    },
    async (request, reply) => {
      const bad = (request.body?.urls ?? []).map(unsafeUrlReason).find(Boolean);
      if (bad) return (reply as FastifyReply).code(400).send({ error: bad });
      if (!Array.isArray(request.body?.urls) || request.body.urls.length === 0) {
        return (reply as FastifyReply)
          .code(400)
          .send({ error: "urls (non-empty array) is required" });
      }
      const result = await serverFor(request).call("bulk_get", request.body);
      if (result.isError) {
        const msg =
          result.content[0]?.type === "text" ? result.content[0].text : "Bulk fetch failed";
        return (reply as FastifyReply).code(422).send({ error: msg });
      }
      const first = result.content[0];
      const data = first?.type === "text" ? parseTextContent(first.text) : {};
      return reply.send(data);
    },
  );
}

// SPDX-License-Identifier: Apache-2.0
/**
 * @nexus/api — Fastify server factory
 *
 * Creates and configures a Fastify instance with:
 *  - Helmet (security headers)
 *  - CORS
 *  - Sensible error defaults
 *  - llm-tracer onRequest hook (zero-cost when NEXUS_TRACING!=true)
 *  - All API route groups mounted under /api/v1
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import swagger from "@fastify/swagger";
import { startTracing, stopTracing } from "@nexus/telemetry";
import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type Span,
} from "@opentelemetry/api";
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";

import {
  deprecationFor,
  deprecationHeaders,
  goneBody,
  isPastSunset,
} from "./lib/api-deprecation.ts";
import { maturityForPath, MATURITY_DESCRIPTION, type Maturity } from "./lib/api-maturity.ts";
import { startAuditExport } from "./lib/audit-export.ts";
import { attachChannels } from "./lib/channels.ts";
import { isDockerAvailable } from "./lib/code-repl/index.ts";
import { familyOf, withCostScope } from "./lib/cost-attribution.ts";
import { costLogStore } from "./lib/cost-log.ts";
import { startDriveBackups } from "./lib/drive-durability.ts";
import { getTracer, enableTracing } from "./lib/llm-tracer/index.ts";
import { idle as idleOrgRuns } from "./lib/org-runtime.ts";
import { initPatStore } from "./lib/pat-store.ts";
import { asUser } from "./lib/provider-keys.ts";
import { makeRateLimitPreHandler, makeUserRateLimitPreHandler } from "./lib/rate-limiter.ts";
import { flushTraces, recordTrace, type LlmStep } from "./lib/request-traces.ts";
import { sentryReporter } from "./lib/sentry-reporter.ts";
import { parseTrustProxy } from "./lib/trust-proxy.ts";
import { loadWebhooks, startDispatcher, stopDispatcher } from "./lib/webhooks.ts";
import { requireAuthWithTier, resolveIdentity } from "./middleware/auth.ts";
import { adminTracesRoutes } from "./routes/admin-traces.ts";
import { adminUsersRoutes } from "./routes/admin-users.ts";
import { adminRoutes } from "./routes/admin.ts";
import { agentsRoutes } from "./routes/agents.ts";
import { apiBridgeRoutes } from "./routes/api-bridge.ts";
import { auditRoutes } from "./routes/audit.ts";
import { authUsersRoutes } from "./routes/auth-users.ts";
import { billingRoutes } from "./routes/billing.ts";
import { boardRoutes } from "./routes/board.ts";
import { botsRoutes } from "./routes/bots.ts";
import { channelRoutes } from "./routes/channels.ts";
import { chatSuggestionsRoutes } from "./routes/chat-suggestions.ts";
import { comparisonRoutes } from "./routes/comparisons.ts";
import { councilRoutes } from "./routes/council.ts";
import { cspReportRoutes } from "./routes/csp-report.ts";
import { diagnosticsRoutes } from "./routes/diagnostics.ts";
import { diffRoutes } from "./routes/diff.ts";
import { discussionRoutes } from "./routes/discussion.ts";
import { docPipelineRoutes } from "./routes/doc-pipeline.ts";
import { execApprovalRoutes } from "./routes/exec-approvals.ts";
import { featureFlagsRoutes } from "./routes/feature-flags.ts";
import { gatewayRoutes } from "./routes/gateway.ts";
import { globalSearchRoutes } from "./routes/global-search.ts";
import { governanceRoutes } from "./routes/governance.ts";
import { healthRoutes } from "./routes/health.ts";
import { hooksRoutes } from "./routes/hooks.ts";
import { ingestRoutes } from "./routes/ingest.ts";
import { libertasRoutes } from "./routes/libertas.ts";
import { llmOauthRoutes } from "./routes/llm-oauth.ts";
import { llmRoutes } from "./routes/llm.ts";
import { localPtyRoutes } from "./routes/local-pty.ts";
import { lspRoutes } from "./routes/lsp.ts";
import { mailIngestRoutes } from "./routes/mail-ingest.ts";
import { mcpOpenApiRoutes } from "./routes/mcp-openapi.ts";
import { mcpServersRoutes } from "./routes/mcp-servers.ts";
import { mcpRoutes } from "./routes/mcp.ts";
import { memoryRoutes } from "./routes/memory.ts";
import { metricsRoutes } from "./routes/metrics.ts";
import { mfaRoutes } from "./routes/mfa.ts";
import { missionRoutes } from "./routes/missions.ts";
import { nlpRoutes } from "./routes/nlp.ts";
import { notificationsRoutes } from "./routes/notifications.ts";
import { oauthRoutes } from "./routes/oauth.ts";
import { oidcRoutes } from "./routes/oidc.ts";
import { openaiBatchRoutes } from "./routes/openai-batch.ts";
import { openaiResponsesRoutes } from "./routes/openai-responses.ts";
import { openaiRoutes } from "./routes/openai.ts";
import { orgHookRoutes, orgRoutes } from "./routes/org.ts";
import { pluginRegistryRoutes } from "./routes/plugin-registry.ts";
import { pluginRunRoutes } from "./routes/plugin-run.ts";
import { queueDashboardRoutes } from "./routes/queue-dashboard.ts";
import { researcherRoutes } from "./routes/researcher.ts";
import { rlhfRoutes } from "./routes/rlhf.ts";
import { runtimeRoutes } from "./routes/runtime.ts";
import { samlRoutes } from "./routes/saml.ts";
import { scimRoutes } from "./routes/scim.ts";
import { scrapingMcpRoutes } from "./routes/scraping-mcp.ts";
import { secretRoutes } from "./routes/secrets.ts";
import { sessionSyncRoutes } from "./routes/session-sync.ts";
import { sseRoutes } from "./routes/sse.ts";
import { statusRoutes } from "./routes/status.ts";
import { threadsRoutes } from "./routes/threads.ts";
import { userDataRoutes } from "./routes/user-data.ts";
import { webhookRoutes } from "./routes/webhooks.ts";
import { workspacesRoutes } from "./routes/workspaces.ts";

// Resolve pino-pretty to an absolute path so pino's transport worker can load it
// under pnpm's strict node_modules layout (bare "pino-pretty" fails to resolve there).
const _require = createRequire(import.meta.url);
const _prettyTarget = (() => {
  try {
    return _require.resolve("pino-pretty");
  } catch {
    return undefined;
  }
})();

// Augment FastifyRequest to carry optional trace span
declare module "fastify" {
  interface FastifyRequest {
    _nexusSpan?: ReturnType<ReturnType<typeof getTracer>["startSpan"]>;
    _llmSteps?: LlmStep[];
  }
}

async function traceLlmRequest(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const steps = request._llmSteps;
  if (!steps?.length) return;
  recordTrace({
    method: request.method,
    url: request.url,
    status: reply.statusCode,
    userId: request.nexusUserId ?? null,
    latencyMs: reply.elapsedTime,
    steps,
  });
}

/** Runs the rest of a request as its caller, with the provider keys they saved. */
export function enterUserContext(
  request: FastifyRequest,
  _reply: FastifyReply,
  done: () => void,
): void {
  request._llmSteps = [];
  void resolveIdentity(request)
    .catch(() => undefined)
    .then(() => asUser(request.nexusUserId ?? null, done, request._llmSteps));
}

/**
 * Apply the deprecation register (`lib/api-deprecation.ts`) to a request.
 *
 * Runs as a preHandler so the route template is known and the headers can still be set. A route marked
 * `deprecated` gets `Deprecation`/`Sunset`/`Link` and is served normally; a route past its sunset — or marked
 * `gone` — answers 410 with the replacement named. Both branches are only reachable when the table has an entry, so
 * the cost on every other request is one array lookup over an empty list.
 */
export function applyDeprecation(
  request: FastifyRequest,
  reply: FastifyReply,
  done: (error?: Error) => void,
): void {
  const route = deprecationFor(request.method, request.routeOptions?.url ?? request.url);
  if (!route) return done();

  const retired = route.stage === "gone" || isPastSunset(route);
  if (retired) {
    void reply.code(410).send(goneBody(route));
    return;
  }
  for (const [name, value] of Object.entries(deprecationHeaders(route))) reply.header(name, value);
  return done();
}

/**
 * Tag every model call made while serving this request with the family of route that caused it, so the monthly
 * cost report can answer "what was the money spent on" and not only "who spent it".
 *
 * The family comes from the route template rather than the URL: `/chat/stream` is a template, while a raw URL
 * carries ids and query strings that would each become a bucket. This runs after `enterUserContext`, so the scope
 * sits inside the user's async context and survives every await the handler makes.
 */
export function enterCostScope(
  request: FastifyRequest,
  _reply: FastifyReply,
  done: () => void,
): void {
  const route = request.routeOptions?.url ?? request.url;
  withCostScope({ family: familyOf(route) }, done);
}

/**
 * The built SPA boots from inline scripts in index.html; allow exactly those by
 * hash so the strict script policy still holds when this server serves the UI.
 */
function spaInlineScriptHashes(spaDir: string | undefined): string[] {
  if (!spaDir) return [];
  let html: string;
  try {
    html = readFileSync(join(spaDir, "index.html"), "utf8");
  } catch {
    return [];
  }
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) =>
      `'sha256-${createHash("sha256")
        .update(m[1] ?? "")
        .digest("base64")}'`,
  );
}

export async function buildServer(): Promise<FastifyInstance> {
  // ── Tracing (zero-cost noop when disabled) ─────────────────────────────────
  if (process.env.NEXUS_TRACING === "true") {
    enableTracing({ serviceName: "nexus-api" });
  }

  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
      transport:
        process.env.NODE_ENV === "development" && _prettyTarget
          ? { target: _prettyTarget, options: { colorize: true } }
          : undefined,
    },
    // Unique request ID on every incoming request — propagated through Pino logs.
    // Format: nexus-<timestamp-hex>-<random-6>
    genReqId: () => `nexus-${Date.now().toString(16)}-${Math.random().toString(36).slice(2, 8)}`,
    // Behind a proxy every request comes from the proxy; per-IP limits need the client's address.
    trustProxy: parseTrustProxy(process.env.NEXUS_TRUST_PROXY),
    // A plugin's first DB/KV call can exceed the 10s default on a cold, low-CPU free host
    // (a fresh Postgres connection over TLS), which would abort startup. 60s absorbs that.
    pluginTimeout: Number(process.env.NEXUS_PLUGIN_TIMEOUT_MS) || 60_000,
  });

  // ── Plugins ───────────────────────────────────────────────────────────────
  // CSP: strict policy for the web app; report-only in dev (NEXUS_CSP_REPORT_ONLY=true)
  // Security note: connectSrc includes ALLOWED_ORIGINS for SSE/CORS compatibility.
  // In production, set ALLOWED_ORIGINS to the specific frontend origin (not wildcard).
  const cspDirectives = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "'strict-dynamic'", ...spaInlineScriptHashes(process.env.NEXUS_SPA_DIR)],
    // The prompt editor (Monaco) fetches its stylesheet and icon font from jsDelivr.
    styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net/npm/"],
    imgSrc: ["'self'", "data:", "blob:"],
    // The loopback address is the code helper a person starts on their own computer (/sandbox/connect).
    connectSrc: [
      "'self'",
      "http://127.0.0.1:4789",
      ...(process.env.ALLOWED_ORIGINS?.split(",") ?? []),
    ],
    fontSrc: ["'self'", "https://cdn.jsdelivr.net/npm/"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
    reportUri: ["/api/v1/csp-report"],
    ...(process.env.NODE_ENV === "production" ? { upgradeInsecureRequests: [] as string[] } : {}),
  };
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: cspDirectives,
      reportOnly: process.env.NEXUS_CSP_REPORT_ONLY === "true",
    },
    hsts:
      process.env.NODE_ENV === "production" ? { maxAge: 31536000, includeSubDomains: true } : false,
    frameguard: { action: "deny" },
    noSniff: true,
  });
  await app.register(cors, {
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(sensible);

  // ── OpenAPI ───────────────────────────────────────────────────────────────
  // The spec is generated from the live route table rather than maintained by
  // hand: the hand-written openapi.yaml covered 21 of ~850 registered paths and
  // was never going to catch up. Registered before the route plugins so it sees
  // every one of them. Each path carries a maturity tag (lib/api-maturity.ts)
  // so a caller can tell a durable endpoint from a synthetic one.
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Nexus API",
        // Contract version, bumped by hand. Deliberately not read from the
        // environment: the generated openapi.yaml is compared byte for byte in
        // CI, and a value that shifts with how the process was started would
        // fail that check for no reason.
        version: "0.1.0",
        description:
          "Generated from the live Fastify route table. Every path carries a maturity tag: " +
          Object.entries(MATURITY_DESCRIPTION)
            .map(([tag, text]) => `\`${tag}\` — ${text}`)
            .join(" "),
        license: { name: "Apache-2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" },
      },
      tags: (Object.keys(MATURITY_DESCRIPTION) as Maturity[]).map((name) => ({
        name,
        description: MATURITY_DESCRIPTION[name],
      })),
      components: {
        securitySchemes: {
          bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
      },
      security: [{ bearerAuth: [] }],
    },
    transform: ({ schema, url }) => {
      const existing = schema?.tags ?? [];
      return { schema: { ...schema, tags: [...existing, maturityForPath(url)] }, url };
    },
  });

  // Served unauthenticated on purpose: a spec third parties build against is
  // useless behind the credential it documents.
  app.get("/openapi.json", { schema: { hide: true } }, async () => app.swagger());

  // ── OpenTelemetry — a server span per request, joined to the caller's trace ─
  const otel = startTracing("nexus-api");
  if (otel) {
    const spans = new WeakMap<FastifyRequest, Span>();
    app.addHook("onRequest", async (request: FastifyRequest, reply) => {
      const path = request.url.split("?")[0] ?? "";
      const span = otel.startSpan(
        `${request.method} ${request.routeOptions.url ?? path}`,
        {
          kind: SpanKind.SERVER,
          attributes: { "http.request.method": request.method, "url.path": path },
        },
        propagation.extract(context.active(), request.headers),
      );
      spans.set(request, span);
      const carrier: Record<string, string> = {};
      propagation.inject(trace.setSpan(context.active(), span), carrier);
      if (carrier["traceparent"]) reply.header("traceparent", carrier["traceparent"]);
    });
    app.addHook("onResponse", async (request: FastifyRequest, reply) => {
      const span = spans.get(request);
      if (!span) return;
      span.setAttribute("http.response.status_code", reply.statusCode);
      if (reply.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
    });
  }

  // ── LLM Tracer — instruments every inbound request ───────────────────────
  app.addHook("onRequest", async (request: FastifyRequest) => {
    const tracer = getTracer();
    if (!tracer.enabled) return;
    const name = `http.${request.method} ${request.url}`;
    const span = tracer.startSpan(name, "root");
    // Correlate span with Fastify's request ID for log tracing
    span.setAttributes({
      "http.method": request.method,
      "http.url": request.url,
      "nexus.req_id": request.id,
    });
    request._nexusSpan = span;
  });

  app.addHook("onResponse", async (request: FastifyRequest, reply) => {
    // LLM trace span
    const span = request._nexusSpan;
    if (span) {
      span.setAttribute("http.status_code", reply.statusCode);
      span.end({ status: reply.statusCode >= 500 ? "error" : "ok" });
    }

    // SLO tracking: record every response for availability + error rate computation
    try {
      const { sloTracker } = await import("./routes/metrics.ts");
      sloTracker.record({
        success: reply.statusCode < 500,
        latencyMs: reply.elapsedTime ?? 0,
      });
    } catch {
      /* metrics not yet loaded */
    }
  });

  // ── Defense in depth: IP + per-user rate limiting on high-value route groups ──
  // Each authenticated /api/v1 group below gets an IP-keyed limiter (throttles a
  // shared-NAT/abusive source) layered with a per-identity limiter (buckets by
  // nexusUserId or the SHA-256'd Bearer when no userId resolves). First prefix
  // match wins. Limits scale with per-call cost: inference/exec/outbound groups
  // are tighter than metadata reads.
  const rlGroups: { prefix: string; ip: number; user: number; keyPrefix: string }[] = [
    // Pre-existing groups (limits unchanged).
    { prefix: "/api/v1/admin", ip: 30, user: 50, keyPrefix: "admin" },
    { prefix: "/api/v1/billing", ip: 20, user: 100, keyPrefix: "billing" },
    { prefix: "/api/v1/council", ip: 30, user: 60, keyPrefix: "council" },
    // §9.3 — remaining high-value authenticated groups (exec / outbound / heavy compute).
    { prefix: "/api/v1/drive", ip: 30, user: 60, keyPrefix: "drive" },
    { prefix: "/api/v1/image-gen", ip: 20, user: 40, keyPrefix: "image-gen" },
    { prefix: "/api/v1/voice", ip: 30, user: 60, keyPrefix: "voice" },
    { prefix: "/api/v1/researcher", ip: 15, user: 30, keyPrefix: "researcher" },
    { prefix: "/api/v1/scraping", ip: 30, user: 60, keyPrefix: "scraping" },
    { prefix: "/api/v1/memory", ip: 120, user: 240, keyPrefix: "memory" },
    { prefix: "/api/v1/agents", ip: 60, user: 120, keyPrefix: "agents" },
    { prefix: "/api/v1/evals", ip: 30, user: 60, keyPrefix: "evals" },
    { prefix: "/api/v1/mcp", ip: 60, user: 120, keyPrefix: "mcp" },
    // Last, so it only catches what no group above names, the gateway included.
    { prefix: "/api/v1/", ip: 300, user: 600, keyPrefix: "v1" },
  ];
  const rlHandlers = rlGroups.map((g) => ({
    prefix: g.prefix,
    ip: makeRateLimitPreHandler({ limit: g.ip, windowMs: 60_000, keyPrefix: g.keyPrefix }),
    user: makeUserRateLimitPreHandler({ limit: g.user, windowMs: 60_000, keyPrefix: g.keyPrefix }),
  }));

  // IP-keyed limiter for the authenticated /api bridge scope (defense in depth).
  const apiScopeRL = makeRateLimitPreHandler({
    limit: Number(process.env.NEXUS_API_RATE_LIMIT) || 300,
    windowMs: 60_000,
    keyPrefix: "api",
  });

  app.addHook("onRequest", async (request: FastifyRequest, reply) => {
    const url = request.url;
    const group = rlHandlers.find((g) => url.startsWith(g.prefix));
    if (!group) return;
    await group.ip(request, reply);
    if (!reply.sent) await group.user(request, reply);
  });

  // ── Cost-log write-behind: flush the pending tail on graceful close ────────
  // A clean SIGTERM/SIGINT deploy drains through app.close() (index.ts
  // gracefulShutdown), so this persists the last debounce window that a plain
  // restart would lose. Bounded + best-effort inside the store — an unclean
  // kill (tsx-watch) never reaches here and stays within the documented
  // few-seconds loss.
  // Audit entries go to a write-once bucket when AUDIT_EXPORT_S3_* names one (NX-FEAT-011).
  const stopAuditExport = startAuditExport(app.log);
  // Drives back up to DRIVE_BACKUP_S3_* so a restart or redeploy does not lose them.
  const stopDriveBackups = startDriveBackups(app.log);

  // ── Webhook delivery
  // Pending deliveries are re-read on boot, so a restart resumes the retry schedule
  // instead of dropping whatever was mid-backoff when the process went down.
  await loadWebhooks().catch(() => undefined);
  startDispatcher();

  app.addHook("onClose", async () => {
    stopDispatcher();
    // Runs that outlast the wait are failed by the boot sweep on the next start.
    stopAuditExport();
    // One last backup, bounded so a slow bucket cannot hold up shutdown.
    await Promise.race([stopDriveBackups(), new Promise((r) => setTimeout(r, 20_000))]);
    await idleOrgRuns(5_000).catch(() => {});
    await flushTraces();
    await costLogStore.close();
    // Spans are exported in batches; the last batch goes out only on shutdown.
    await stopTracing().catch(() => {});
  });

  // ── Global error handler ──────────────────────────────────────────────────
  // Handlers destructure the body. No body at all reads as an empty object, so the field checks
  // answer; JSON `null` is the one valid document that would still throw.
  app.addHook("preValidation", async (request, reply) => {
    if (request.body === undefined && !request.headers["content-type"] && request.method !== "GET")
      request.body = {};
    if (request.body === null && request.headers["content-type"]?.includes("json")) {
      return reply.code(400).send({
        error: "invalid_request",
        message: "The JSON body must not be null.",
        statusCode: 400,
      });
    }
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    app.log.error(error);

    // A path or query parameter is free text, so a malformed uuid reaches Postgres and comes back
    // as SQLSTATE 22P02 (invalid_text_representation). That is a client mistake, not a server
    // fault: answer 400 without echoing the failed SQL back to the caller.
    const sqlState =
      (error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
    // Drivers differ in whether they attach the SQLSTATE to the wrapped error, and drizzle wraps
    // the driver error in a DrizzleQueryError; the message is the one signal every driver keeps.
    const invalidUuid =
      sqlState === "22P02" || /invalid input syntax for type uuid/i.test(error.message);
    if (invalidUuid) {
      reply.code(400).send({
        error: "invalid_request",
        message: "An id in the path or query is not a valid identifier.",
        statusCode: 400,
      });
      return;
    }

    // Postgres text cannot hold NUL: the same free-text input, a different SQLSTATE.
    if (sqlState === "22021" || /invalid byte sequence for encoding/i.test(error.message)) {
      reply.code(400).send({
        error: "invalid_request",
        message: "The request contains a character that cannot be stored.",
        statusCode: 400,
      });
      return;
    }

    const statusCode = error.statusCode ?? 500;

    // Capture unexpected 500s in Sentry (fire-and-forget)
    if (statusCode >= 500) {
      sentryReporter.captureException(error, {
        request_id: request.id,
        url: request.url,
        method: request.method,
        userId: request.nexusUserId,
      });
    }

    reply.code(statusCode).send({
      error: statusCode >= 500 ? "Internal Server Error" : error.message,
      statusCode,
    });
  });

  // ── Health (no prefix — /health, /health/ready) ───────────────────────────
  await app.register(healthRoutes);

  // ── Status (no prefix — /status) ───────────────────────────────
  // The five dependencies named, each with what was measured, for a status page rather than a
  // load balancer. It reads the boot-time Docker answer instead of starting its own client.
  await app.register(async (statusApp) => {
    await statusRoutes(statusApp, {
      dockerReady: isDockerAvailable(),
      sandboxReady: () => true,
      servesUi: !!process.env.NEXUS_SPA_DIR,
    });
  });

  // ── BullMQ dashboard (/admin/queues, opt-in) ──────────────────────────────
  await app.register(queueDashboardRoutes);

  // ── API v1 routes ─────────────────────────────────────────────────────────
  await app.register(
    async (api) => {
      api.addHook("preHandler", enterUserContext);
      api.addHook("preHandler", applyDeprecation);
      api.addHook("preHandler", enterCostScope);
      api.addHook("onResponse", traceLlmRequest);
      // Core platform
      await api.register(ingestRoutes);
      await api.register(councilRoutes);
      await api.register(discussionRoutes);
      await api.register(execApprovalRoutes);
      await api.register(secretRoutes);
      await api.register(runtimeRoutes);
      await api.register(governanceRoutes);
      await api.register(auditRoutes);
      await api.register(gatewayRoutes);
      await api.register(sseRoutes);

      // Extended platform
      await api.register(chatSuggestionsRoutes);

      // Full-feature pages
      await api.register(nlpRoutes);
      await api.register(mailIngestRoutes);
      await api.register(billingRoutes);
      await api.register(adminRoutes);
      await api.register(featureFlagsRoutes);
      await api.register(channelRoutes);
      await api.register(boardRoutes);

      // K — new backbone routes
      await api.register(memoryRoutes);
      await api.register(sessionSyncRoutes);
      await api.register(researcherRoutes);

      // N — scraping-mcp, doc-pipeline, /mcp endpoint
      await api.register(scrapingMcpRoutes);
      await api.register(docPipelineRoutes);
      await api.register(mcpRoutes);
      await api.register(mcpServersRoutes);
      await api.register(mcpOpenApiRoutes);

      // R — hooks registry + alert engine
      await api.register(hooksRoutes);

      // S — librarian + file-explorer agents, bot webhooks
      await api.register(agentsRoutes);
      await api.register(botsRoutes);

      // P — rlhf, sft-tagger, llm-router, scenario-planner
      await api.register(rlhfRoutes);
      await api.register(pluginRegistryRoutes);
      await api.register(pluginRunRoutes);
      await api.register(llmRoutes);

      // Y — redteam: input perturbation + Prometheus metrics
      await api.register(metricsRoutes);

      // Z — OAuth SSO (Google + GitHub)
      await api.register(oauthRoutes);

      // Z — Provider OAuth (BYO Vertex via Google) — SEPARATE from SSO above
      await api.register(llmOauthRoutes);

      // Enterprise — user auth, workspaces, MFA
      await api.register(authUsersRoutes);
      await api.register(userDataRoutes);
      await api.register(workspacesRoutes);
      await api.register(mfaRoutes);

      // AF — Libertas: public free-tier endpoint (no auth required)
      await api.register(libertasRoutes);

      // Enterprise — SCIM 2.0 provisioning + admin user management
      await api.register(scimRoutes);
      await api.register(adminUsersRoutes);
      // Scoped under /traces (playtest e2e round): adminTracesRoutes previously
      // registered its bare / and /:id handlers at the /api/v1 root, so ANY
      // unknown single-segment v1 path (e.g. /api/v1/agents) resolved to the
      // trace lookup and answered "trace_not_found" instead of a plain 404.
      await api.register(adminTracesRoutes, { prefix: "/traces" });

      // Enterprise — generic OIDC SSO (Okta, Azure AD, Keycloak, etc.)
      await api.register(oidcRoutes);

      // Enterprise — SAML 2.0 SSO (Okta, Azure AD, Google Workspace, etc.)
      await api.register(samlRoutes);

      // Language servers — status and lifecycle (spawns gated by exec policy)
      await api.register(lspRoutes);

      // System diagnostics — consolidated operability endpoint
      await api.register(diagnosticsRoutes);

      // Webhook subscriptions for the long jobs (missions, research, workflows, council
      // discussions) — the durable half of "it finished", for a caller with a server of
      // their own that does not want to poll.
      await api.register(webhookRoutes);

      // Saved A/B comparisons of two council runs.
      await api.register(comparisonRoutes);

      // One search box across sessions, discussions, knowledge bases, workflows, the graph.
      await api.register(globalSearchRoutes);

      // Org routine webhooks: unauthenticated, verified by per-routine HMAC.
      await api.register(orgHookRoutes);

      // Browsers report CSP violations here without credentials.
      await api.register(cspReportRoutes);
    },
    { prefix: "/api/v1" },
  );

  // ── API-bridge routes (/api/* — no version prefix) ─────────────────────
  // Bridges legacy frontend call surface to the Nexus backend.
  // Auth-gated: every /api/* route now requires a valid Bearer token.
  // (Individual route-level auth in api-bridge.ts is retained for double-check.)
  await app.register(
    async (scoped) => {
      // requireAuthWithTier validates identically to requireAuth AND resolves
      // request.nexusUserId — every /api route gets its caller identity (the
      // LLM response cache keys on it for per-user isolation).
      scoped.addHook("preHandler", requireAuthWithTier);
      scoped.addHook("preHandler", apiScopeRL);
      scoped.addHook("preHandler", enterUserContext);
      scoped.addHook("preHandler", applyDeprecation);
      scoped.addHook("preHandler", enterCostScope);
      scoped.addHook("onResponse", traceLlmRequest);
      await scoped.register(apiBridgeRoutes);
      await scoped.register(notificationsRoutes);
      await scoped.register(threadsRoutes);
      await scoped.register(diffRoutes);
      await scoped.register(missionRoutes);
      await scoped.register(orgRoutes);
      // Local PTY terminal plane (localhost-only, spawns real processes).
      await scoped.register(localPtyRoutes);
    },
    { prefix: "/api" },
  );

  // ── OpenAI-compatible API (/v1/*): an OpenAI client's base URL points here ──
  await app.register(
    async (v1) => {
      // An empty body with `content-type: application/json` is not an error here:
      // DELETE and POST from ordinary HTTP clients send the header and no bytes, and
      // Fastify's default parser answers that with a 400 before any route sees it.
      // Routes read `request.body ?? {}`, so an empty body becomes `{}`. Scoped to
      // /v1 so the Slack route keeps its own raw-body parser in ../bots.
      v1.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => {
        const raw = typeof body === "string" ? body.trim() : body;
        if (raw === "" || raw === undefined) return done(null, {});
        try {
          done(null, JSON.parse(raw as string));
        } catch {
          done(new Error("Body is not valid JSON"), undefined);
        }
      });
      v1.addHook("preHandler", requireAuthWithTier);
      v1.addHook("preHandler", apiScopeRL);
      v1.addHook("preHandler", enterUserContext);
      v1.addHook("onResponse", traceLlmRequest);
      await v1.register(openaiRoutes);
      await v1.register(openaiResponsesRoutes);
      await v1.register(openaiBatchRoutes);
    },
    { prefix: "/v1" },
  );

  // ── PAT hydration (playtest round 5) ─────────────────────────────────────
  // Rebuild the in-memory PAT cache from the api_keys table (source of truth)
  // so tokens survive restarts. No-op in tests / without a reachable DB.
  await initPatStore();

  // ── Built SPA (desktop / single-origin deploys) ───────────────────────────
  // NEXUS_SPA_DIR points at apps/ui's build output. Serving it from the API
  // is what lets the desktop app run on one origin, so the UI's /api/* calls
  // are same-origin exactly as they are in a browser. Unset in cloud
  // deployments, where a CDN serves the SPA and this block never registers.
  const spaDir = process.env.NEXUS_SPA_DIR;
  if (spaDir) {
    const fastifyStatic = (await import("@fastify/static")).default;
    await app.register(fastifyStatic, { root: spaDir, wildcard: false });
    // Other sites' pages load the embeddable widget; every other file stays same-origin.
    app.addHook("onSend", async (request, reply) => {
      if (request.url.split("?")[0] === "/widget.js")
        reply.header("Cross-Origin-Resource-Policy", "cross-origin");
    });
    // Client-side routing: any non-/api path that matched no file is the SPA
    // shell, not a 404. API paths keep answering 404 as JSON — a deep link
    // typo must not look like a working endpoint returning HTML.
    app.setNotFoundHandler((request, reply) => {
      if (request.method !== "GET" || /^\/(api|v1)(\/|\?|$)/.test(request.url)) {
        return reply.code(404).send({ error: "Not Found", statusCode: 404 });
      }
      return reply.sendFile("index.html");
    });
  }

  attachChannels(app.server);
  return app;
}

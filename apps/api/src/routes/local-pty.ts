// SPDX-License-Identifier: Apache-2.0
/**
 * Local PTY routes — Nexus's agent-CLI terminal plane, LOCALHOST
 * ONLY. These spawn real processes on the machine the API runs on (agent
 * CLIs like `claude`, `codex`, `grok`, …) and stream their output over SSE.
 *
 * Security model:
 *   - Every spawn passes the exec policy (lib/exec-policy). A denied command
 *     never starts; one the policy stops for returns 202 with an approval id
 *     that a human answers through /api/v1/exec/approvals, and the same request
 *     replayed with that id spawns exactly the command that was approved.
 *   - Every route 403s unless the request comes from a loopback address
 *     (127.0.0.0/8, ::1, or ::ffff:127.x). NEXUS_LOCAL_PTY_FORCE=1 is honoured
 *     only outside production (tests / remote debugging); a deployed server
 *     cannot opt into serving host shells, whatever its environment says.
 *   - Command names are validated by @nexus/pty (isSafeCommandName) before
 *     PATH resolution; metacharacters never reach a shell.
 *   - Sessions are per-process (in-memory) and die with the API — there is
 *     no persistence surface and no cross-user access.
 *
 * Routes:
 *   GET    /local/pty           — list sessions
 *   POST   /local/pty           — spawn { command, args?, cwd?, cols?, rows? }
 *   GET    /local/pty/:id/stream — SSE: data events + exit event
 *   POST   /local/pty/:id/write  — { data }
 *   POST   /local/pty/:id/resize — { cols, rows }
 *   DELETE /local/pty/:id        — kill
 */
import { randomUUID } from "node:crypto";

import { PtyManager } from "@nexus/pty";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { loadApprovalStore } from "../lib/exec-approvals.ts";
import { guardExec } from "../lib/exec-guard.ts";
import type { ExecAction } from "../lib/exec-policy/index.ts";
import { ownerIdFor } from "../lib/owner.ts";
import { peerIsLoopback } from "../lib/rate-limiter.ts";

// ── Singleton ────────────────────────────────────────────────────────────────

const ptyManager = new PtyManager();
/** Session id → the account that started it; every other account sees nothing of it. */
const owners = new Map<string, string>();
const mine = (request: FastifyRequest, id: string) => owners.get(id) === ownerIdFor(request);

// ── Localhost gate ───────────────────────────────────────────────────────────

// Development escape hatch only: in production the loopback requirement is
// absolute, so a stray env var can never expose host terminals on a deployed site.
const FORCE_LOCAL =
  process.env.NEXUS_LOCAL_PTY_FORCE === "1" && process.env.NODE_ENV !== "production";

async function gateLocal(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (FORCE_LOCAL || peerIsLoopback(request)) return;
  await reply.code(403).send({
    error: "local_only",
    message: "PTY routes are localhost-only (they spawn processes on this machine)",
  });
}

// Auth is provided by the /api scope hook (requireAuthWithTier) in server.ts;
// this gate adds the localhost-only restriction on top of it.
const requireLocal = {
  preHandler: [gateLocal],
};

// ── Route group ──────────────────────────────────────────────────────────────

/** Probe whether a local service (e.g. Ollama) answers on its configured URL. */
async function probeLocalService(url: string, timeoutMs = 1500): Promise<boolean> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, method: "GET" });
      return res.ok;
    } finally {
      clearTimeout(t);
    }
  } catch {
    return false;
  }
}

export async function localPtyRoutes(app: FastifyInstance): Promise<void> {
  await loadApprovalStore();

  /**
   * GET /local/status — deployment-model surface (localhost only, like every
   * other /local route). Answers the questions an operator or the UI asks:
   * is this request loopback, is the PTY plane reachable, which agent CLIs
   * are installed, and is a local Ollama answering? On the hosted site this
   * route is 403 (the loopback gate) — which IS the answer to "is this the
   * local dev box or the deployed server".
   */
  app.get("/local/status", requireLocal, async (request, reply) => {
    const ollamaUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/$/, "");
    const [ollamaUp, codexPath, claudePath, codePath] = await Promise.all([
      probeLocalService(ollamaUrl),
      Promise.resolve(ptyManager.commandPath("codex")),
      Promise.resolve(ptyManager.commandPath("claude")),
      Promise.resolve(ptyManager.commandPath("code")),
    ]);
    return reply.send({
      local: {
        loopback: peerIsLoopback(request),
        forceEnabled: FORCE_LOCAL,
        ptyReachable: FORCE_LOCAL || peerIsLoopback(request),
      },
      pty: {
        sessions: ptyManager.list().length,
        live: ptyManager.liveCount,
      },
      agentClis: {
        codex: codexPath !== null,
        claude: claudePath !== null,
        vscode: codePath !== null,
      },
      ollama: {
        url: ollamaUrl,
        reachable: ollamaUp,
      },
      deployment: peerIsLoopback(request) ? "local" : FORCE_LOCAL ? "local_forced" : "hosted",
    });
  });

  /** GET /local/pty — list live sessions (tail included for context). */
  app.get("/local/pty", requireLocal, async (request, reply) => {
    return reply.send({ sessions: ptyManager.list().filter((s) => mine(request, s.id)) });
  });

  /** POST /local/pty — spawn a PTY session. */
  app.post<{
    Body: {
      command?: string;
      args?: string[];
      cwd?: string;
      cols?: number;
      rows?: number;
      /** A granted approval for exactly this command, from the exec gate. */
      approvalId?: string;
    };
  }>("/local/pty", requireLocal, async (request, reply) => {
    const command = (request.body.command ?? "").trim();
    if (!command) {
      return reply.code(400).send({ error: "command_required", message: "command is required" });
    }
    if (command.length > 500) {
      return reply.code(400).send({ error: "command_too_long" });
    }
    const args = Array.isArray(request.body.args)
      ? request.body.args.map((a) => a.slice(0, 1000)).slice(0, 100)
      : [];

    // The gate runs before anything is resolved on PATH: a denied command must
    // not even be looked up, let alone started.
    const action: ExecAction = {
      surface: "pty",
      command,
      args,
      ...(request.body.cwd ? { cwd: request.body.cwd } : {}),
    };
    if ((await guardExec(request, reply, action, request.body.approvalId)) === "handled") return;

    try {
      const id = `pty-${randomUUID().slice(0, 12)}`;
      owners.set(id, ownerIdFor(request));
      const session = ptyManager.spawn({
        id,
        command,
        args,
        cwd: request.body.cwd,
        cols: Math.min(500, Math.max(10, Math.round(request.body.cols ?? 80))),
        rows: Math.min(200, Math.max(5, Math.round(request.body.rows ?? 24))),
      });
      return reply.code(201).send({ session });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "spawn_failed", message: msg });
    }
  });

  /** GET /local/pty/:id/stream — SSE stream of output + exit. */
  app.get<{ Params: { id: string } }>(
    "/local/pty/:id/stream",
    requireLocal,
    async (request, reply) => {
      const id = request.params.id;
      let session;
      try {
        session = mine(request, id) ? ptyManager.list().find((s) => s.id === id) : undefined;
        if (!session)
          return reply.code(404).send({ error: "not_found", message: `no pty session ${id}` });
      } catch {
        return reply.code(404).send({ error: "not_found" });
      }
      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      const sse = (ev: unknown) => {
        if (!raw.destroyed) raw.write(`data: ${JSON.stringify(ev)}\n\n`);
      };

      const offs: (() => void)[] = [];
      const unsubscribe = () => offs.splice(0).forEach((off) => off());
      raw.on("close", unsubscribe);
      sse({ type: "attached", id });
      // onData replays the retained tail, and onExit fires immediately for an exited session.
      offs.push(ptyManager.onData(id, (data) => sse({ type: "data", data })));
      offs.push(
        ptyManager.onExit(id, (info) => {
          sse({ type: "exit", ...info });
          unsubscribe();
          if (!raw.destroyed) raw.end();
        }),
      );
    },
  );

  /** POST /local/pty/:id/write — send input to a session. */
  app.post<{ Params: { id: string }; Body: { data?: string } }>(
    "/local/pty/:id/write",
    requireLocal,
    async (request, reply) => {
      if (!mine(request, request.params.id)) return reply.code(404).send({ error: "not_found" });
      const data = request.body.data ?? "";
      if (typeof data !== "string" || data.length > 64_000) {
        return reply
          .code(400)
          .send({ error: "data_invalid", message: "body.data must be a string ≤ 64k" });
      }
      try {
        ptyManager.write(request.params.id, data);
        return reply.send({ ok: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.code(400).send({ error: "write_failed", message: msg });
      }
    },
  );

  /** POST /local/pty/:id/resize — resize a session. */
  app.post<{ Params: { id: string }; Body: { cols?: number; rows?: number } }>(
    "/local/pty/:id/resize",
    requireLocal,
    async (request, reply) => {
      if (!mine(request, request.params.id)) return reply.code(404).send({ error: "not_found" });
      const cols = Math.min(500, Math.max(10, Math.round(request.body.cols ?? 80)));
      const rows = Math.min(200, Math.max(5, Math.round(request.body.rows ?? 24)));
      try {
        ptyManager.resize(request.params.id, cols, rows);
        return reply.send({ ok: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.code(400).send({ error: "resize_failed", message: msg });
      }
    },
  );

  /** DELETE /local/pty/:id — kill AND remove a session (gone from the list). */
  app.delete<{ Params: { id: string } }>("/local/pty/:id", requireLocal, async (request, reply) => {
    if (!mine(request, request.params.id)) return reply.code(404).send({ error: "not_found" });
    ptyManager.remove(request.params.id);
    owners.delete(request.params.id);
    return reply.send({ ok: true });
  });
}

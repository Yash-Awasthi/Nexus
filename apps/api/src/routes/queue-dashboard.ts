// SPDX-License-Identifier: Apache-2.0
/**
 * Bull Board at /admin/queues: the BullMQ dashboard, served by the API itself.
 *
 * Mounted only when REDIS_URL and NEXUS_QUEUE_DASHBOARD_PASSWORD are both set. The
 * dashboard is a browser page, which cannot send the API's bearer tokens, so it sits
 * behind HTTP Basic auth (user "admin") instead.
 */
import { timingSafeEqual } from "node:crypto";

import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { FastifyAdapter } from "@bull-board/fastify";
import { redisConnection } from "@nexus/agent-core/kernel";
import { Queue } from "bullmq";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

const BASE_PATH = "/admin/queues";
const QUEUE_NAMES = ["nexus-high", "nexus-medium", "nexus-low", "nexus-dlq"];

/** True when `header` is HTTP Basic credentials for admin:`password`. */
export function basicAuthMatches(header: string | undefined, password: string): boolean {
  if (!header?.startsWith("Basic ")) return false;
  const given = Buffer.from(header.slice(6), "base64");
  const expected = Buffer.from(`admin:${password}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const FAILURE_LIMIT = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;
// Counts are per process, so each replica allows its own ten; move them to the shared KV if the
// dashboard is ever scaled out.
const failures = new Map<string, { count: number; since: number }>();

/** Whether `ip` has used up its wrong passwords; counts this one when `failed`. */
function lockedOut(ip: string, failed: boolean): boolean {
  const now = Date.now();
  if (failures.size > 10_000)
    for (const [k, v] of failures) if (now - v.since > FAILURE_WINDOW_MS) failures.delete(k);
  let f = failures.get(ip);
  if (!f || now - f.since > FAILURE_WINDOW_MS) f = { count: 0, since: now };
  if (failed) f.count++;
  failures.set(ip, f);
  return f.count > FAILURE_LIMIT || (!failed && f.count >= FAILURE_LIMIT);
}

export async function queueDashboardRoutes(app: FastifyInstance): Promise<void> {
  const redisUrl = process.env.REDIS_URL;
  const password = process.env.NEXUS_QUEUE_DASHBOARD_PASSWORD;
  if (!redisUrl || !password) return;

  const connection = redisConnection(redisUrl);
  const queues = QUEUE_NAMES.map((name) => new Queue(name, { connection }));
  const serverAdapter = new FastifyAdapter();
  serverAdapter.setBasePath(BASE_PATH);
  createBullBoard({ queues: queues.map((q) => new BullMQAdapter(q)), serverAdapter });

  await app.register(async (scope) => {
    scope.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
      // Checked before the password, so a right guess past the limit is refused like a wrong one.
      const ok = basicAuthMatches(request.headers.authorization, password);
      if (lockedOut(request.ip, !ok)) {
        await reply.code(429).header("Retry-After", "900").send({ error: "too_many_attempts" });
        return;
      }
      if (ok) return;
      await reply
        .code(401)
        .header("WWW-Authenticate", 'Basic realm="nexus-queues"')
        .send({ error: "unauthorized" });
    });
    await scope.register(serverAdapter.registerPlugin(), { prefix: BASE_PATH });
  });
  app.addHook("onClose", async () => {
    await Promise.all(queues.map((q) => q.close()));
  });
}

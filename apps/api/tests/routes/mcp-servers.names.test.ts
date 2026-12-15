// SPDX-License-Identifier: Apache-2.0
/** A server name is unique per account: a clash is a 409 the UI can show, never a 500. */
import crypto from "node:crypto";

import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

const SECRET = "mcp-names-secret";
const DB = "pglite://:memory:mcp-names";
process.env.NEXUS_JWT_SECRET = SECRET;
process.env.DATABASE_URL = DB;

const { migrateEmbedded } = await import("../../src/lib/migrate-embedded.ts");
const { closePgPools, getPgPool } = await import("../../src/lib/pg-pool.ts");
const { mcpServersRoutes } = await import("../../src/routes/mcp-servers.ts");
const { isUniqueViolation } = await import("../../src/lib/db-errors.ts");
const { db } = await import("@nexus/db");
const { users } = await import("@nexus/db/schema");

const USER = crypto.randomUUID();
const OTHER = crypto.randomUUID();
let app: FastifyInstance;

function call(method: "POST" | "PUT" | "DELETE", url: string, userId: string, payload?: object) {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub: userId, role: "agent", iat: now, exp: now + 3600 });
  const sig = crypto.createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url");
  return app.inject({
    method,
    url,
    headers: { authorization: `Bearer ${head}.${body}.${sig}` },
    ...(payload ? { payload: payload as Record<string, unknown> } : {}),
  });
}
const server = (name: string) => ({
  name,
  transportType: "http",
  endpoint: "https://example.com/mcp",
});

beforeAll(async () => {
  await migrateEmbedded(getPgPool(DB)!);
  await db.insert(users).values([
    { id: USER, email: "user@example.com", passwordHash: "x" },
    { id: OTHER, email: "other@example.com", passwordHash: "x" },
  ]);
  app = Fastify();
  await app.register(mcpServersRoutes);
  await app.ready();
}, 120_000);
afterAll(async () => {
  await app.close();
  await closePgPools();
});

it("refuses a second server with the same name, and a rename onto one, with 409", async () => {
  const first = await call("POST", "/mcp/servers", USER, server("tools"));
  expect(first.statusCode).toBe(201);
  expect((await call("POST", "/mcp/servers", USER, server("tools"))).json()).toEqual({
    error: "name_taken",
  });

  const second = await call("POST", "/mcp/servers", USER, server("other-tools"));
  const renamed = await call("PUT", `/mcp/servers/${second.json().id}`, USER, { name: "tools" });
  expect(renamed.statusCode).toBe(409);
});

it("lets another account, or the same one after a delete, use the name", async () => {
  expect((await call("POST", "/mcp/servers", OTHER, server("shared"))).statusCode).toBe(201);
  const mine = await call("POST", "/mcp/servers", USER, server("shared"));
  expect(mine.statusCode).toBe(201);
  await call("DELETE", `/mcp/servers/${mine.json().id}`, USER);
  expect((await call("POST", "/mcp/servers", USER, server("shared"))).statusCode).toBe(201);
});

it("finds the unique violation under Drizzle's wrapper, and only that", () => {
  const pg = Object.assign(new Error("duplicate key value"), { code: "23505" });
  expect(isUniqueViolation(new Error("Failed query: insert", { cause: pg }))).toBe(true);
  expect(isUniqueViolation(Object.assign(new Error("x"), { code: "23503" }))).toBe(false);
  expect(isUniqueViolation(new Error("unique-looking message"))).toBe(false);
});

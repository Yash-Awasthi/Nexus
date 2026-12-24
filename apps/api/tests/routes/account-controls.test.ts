// SPDX-License-Identifier: Apache-2.0
/** Controls that used to end in a dead end: the last owner, a repeated workspace name, reset without mail. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vite-plus/test";

const DB = "pglite://:memory:account-controls";
process.env.NEXUS_JWT_SECRET = "account-controls-secret";
process.env.DATABASE_URL = DB;
process.env.NEXUS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-account-controls-"));
delete process.env.RESEND_API_KEY;

const { migrateEmbedded } = await import("../../src/lib/migrate-embedded.ts");
const { closePgPools, getPgPool } = await import("../../src/lib/pg-pool.ts");
const { authUsersRoutes } = await import("../../src/routes/auth-users.ts");
const { adminUsersRoutes } = await import("../../src/routes/admin-users.ts");
const { workspacesRoutes } = await import("../../src/routes/workspaces.ts");

let app: FastifyInstance;

beforeAll(async () => {
  await migrateEmbedded(getPgPool(DB)!);
  app = Fastify();
  for (const routes of [authUsersRoutes, adminUsersRoutes, workspacesRoutes])
    await app.register(routes, { prefix: "/api/v1" });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await closePgPools();
});

async function register(email: string, role: string) {
  const reg = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    payload: { email, password: "Controls-pass-1!" },
  });
  const { accessToken, user } = reg.json<{ accessToken: string; user: { id: string } }>();
  await getPgPool(DB)!.query("UPDATE users SET role = $1 WHERE id = $2", [role, user.id]);
  return { id: user.id, headers: { authorization: `Bearer ${accessToken}` } };
}

it("keeps at least one owner", async () => {
  const owner = await register("one@example.com", "owner");
  const other = await register("two@example.com", "admin");
  const demote = () =>
    app.inject({
      method: "PATCH",
      url: `/api/v1/admin/users/${owner.id}`,
      headers: other.headers,
      payload: { role: "member" },
    });
  const refused = await demote();
  expect(refused.statusCode, refused.body).toBe(409);
  expect(refused.json<{ message: string }>().message).toContain("Make someone else an owner first");

  await getPgPool(DB)!.query("UPDATE users SET role = 'owner' WHERE id = $1", [other.id]);
  expect((await demote()).statusCode).toBe(200);
});

it("lets two people use the same workspace name, but not the same chosen slug", async () => {
  const create = (headers: Record<string, string>, payload: object) =>
    app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload });
  const a = await register("ws-a@example.com", "member");
  const b = await register("ws-b@example.com", "member");
  expect((await create(a.headers, { name: "Product team" })).statusCode).toBe(201);
  const second = await create(b.headers, { name: "Product team" });
  expect(second.statusCode, second.body).toBe(201);
  expect((await create(b.headers, { name: "X", slug: "product-team" })).statusCode).toBe(409);
  // A name with no letters the slug can use still works.
  expect((await create(b.headers, { name: "团队" })).statusCode).toBe(201);
});

it("says a server without mail cannot reset passwords, whoever asks", async () => {
  vi.stubEnv("NODE_ENV", "production");
  for (const email of ["one@example.com", "nobody@example.com"]) {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/forgot-password",
      payload: { email },
    });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json<{ error: string }>().error).toBe("mail_not_configured");
  }
  vi.unstubAllEnvs();
});

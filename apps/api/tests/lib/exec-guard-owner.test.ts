// SPDX-License-Identifier: Apache-2.0
/** Work with no request behind it starts a host process only for an admin's account, or on the desktop. */
import crypto from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, it } from "vite-plus/test";

const DB = "pglite://:memory:exec-guard-owner";
process.env.DATABASE_URL = DB;
delete process.env.NEXUS_DESKTOP;

const { migrateEmbedded } = await import("../../src/lib/migrate-embedded.ts");
const { closePgPools, getPgPool } = await import("../../src/lib/pg-pool.ts");
const { ownerMayRunHostProcess } = await import("../../src/lib/exec-guard.ts");
const { db } = await import("@nexus/db");
const { users } = await import("@nexus/db/schema");

const OWNER = crypto.randomUUID();
const ADMIN = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const GONE = crypto.randomUUID();

beforeAll(async () => {
  await migrateEmbedded(getPgPool(DB)!);
  await db.insert(users).values([
    { id: OWNER, email: "owner@example.com", passwordHash: "x", role: "owner" },
    { id: ADMIN, email: "admin@example.com", passwordHash: "x", role: "admin" },
    { id: MEMBER, email: "member@example.com", passwordHash: "x", role: "member" },
    {
      id: GONE,
      email: "gone@example.com",
      passwordHash: "x",
      role: "admin",
      deletedAt: new Date(),
    },
  ]);
}, 120_000);
afterEach(() => {
  delete process.env.NEXUS_DESKTOP;
});
afterAll(() => closePgPools());

it("lets an owner or admin account through on a shared server, and no one else", async () => {
  expect(await ownerMayRunHostProcess(OWNER)).toBe(true);
  expect(await ownerMayRunHostProcess(ADMIN)).toBe(true);
  expect(await ownerMayRunHostProcess(MEMBER)).toBe(false);
  expect(await ownerMayRunHostProcess(GONE)).toBe(false);
  expect(await ownerMayRunHostProcess(crypto.randomUUID())).toBe(false);
  expect(await ownerMayRunHostProcess("not-a-uuid")).toBe(false);
});

it("lets the desktop app's one user through", async () => {
  process.env.NEXUS_DESKTOP = "1";
  expect(await ownerMayRunHostProcess(MEMBER)).toBe(true);
});

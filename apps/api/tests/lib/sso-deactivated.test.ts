// SPDX-License-Identifier: Apache-2.0
/** A deactivated account's address stays closed to SSO: a clear 403, not a 500 from the unique email. */
import crypto from "node:crypto";

import { afterAll, beforeAll, expect, it } from "vite-plus/test";

const DB = "pglite://:memory:sso-deactivated";
process.env.DATABASE_URL = DB;

const { migrateEmbedded } = await import("../../src/lib/migrate-embedded.ts");
const { closePgPools, getPgPool } = await import("../../src/lib/pg-pool.ts");
const { refuseDeactivated, SsoPolicyError } = await import("../../src/lib/sso-provisioning.ts");
const { db } = await import("@nexus/db");
const { users } = await import("@nexus/db/schema");

beforeAll(async () => {
  await migrateEmbedded(getPgPool(DB)!);
  await db.insert(users).values([
    {
      id: crypto.randomUUID(),
      email: "gone@example.com",
      passwordHash: "x",
      deletedAt: new Date(),
    },
    { id: crypto.randomUUID(), email: "live@example.com", passwordHash: "x" },
  ]);
}, 120_000);
afterAll(() => closePgPools());

it("refuses a deactivated account's address with 403 account_disabled", async () => {
  const err = await refuseDeactivated("gone@example.com").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(SsoPolicyError);
  expect(err).toMatchObject({ statusCode: 403, code: "account_disabled" });
});

it("lets a live account and an unknown address through", async () => {
  await expect(refuseDeactivated("live@example.com")).resolves.toBeUndefined();
  await expect(refuseDeactivated("new@example.com")).resolves.toBeUndefined();
});

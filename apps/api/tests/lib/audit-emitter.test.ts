// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { legacyPayloadHash, payloadHash } from "../../src/lib/audit-emitter.ts";

vi.unmock("pg");
vi.unmock("@nexus/db");

describe("payloadHash", () => {
  it("covers nested fields and ignores key order", () => {
    const entry = { user: { role: "member", id: 1 }, at: [{ b: 1, a: 2 }] };
    expect(payloadHash({ at: [{ a: 2, b: 1 }], user: { id: 1, role: "member" } })).toBe(
      payloadHash(entry),
    );
    const edited = { ...entry, user: { role: "admin", id: 1 } };
    expect(payloadHash(edited)).not.toBe(payloadHash(entry));
    // What the older hash missed, and why entries are no longer written with it.
    expect(legacyPayloadHash(edited)).toBe(legacyPayloadHash(entry));
  });

  it("hashes what JSONB returns", () => {
    const at = new Date(0);
    expect(payloadHash({ at, gone: undefined })).toBe(payloadHash({ at: at.toISOString() }));
    expect(payloadHash(undefined)).toBe(payloadHash(null));
  });
});

describe("emitAuditEvent without transactions", () => {
  it("retries when another process took the sequence, and gives up on other errors", async () => {
    vi.resetModules();
    const taken = [3];
    let latest = 3;
    let refuse = 2;
    const insert = vi.fn(async (row: { sequence: number }) => {
      if (refuse-- > 0) {
        taken.push(++latest);
        throw Object.assign(new Error("Failed query"), { cause: { code: "23505" } });
      }
      taken.push(row.sequence);
    });
    const query = {
      from: () => query,
      orderBy: () => query,
      limit: async () => [{ sequence: latest, chainHash: "h" }],
    };
    vi.doMock("@nexus/db", () => ({
      db: {
        transaction: async () => {
          throw new Error("No transactions support in neon-http driver");
        },
        select: () => query,
        insert: () => ({ values: insert }),
      },
    }));
    vi.stubEnv("DATABASE_URL", "postgresql://unused");
    const { emitAuditEvent } = await import("../../src/lib/audit-emitter.ts");
    const event = { entityType: "t", entityId: randomUUID(), action: "a", actor: "x" };
    await emitAuditEvent(event);
    expect(taken).toEqual([3, 4, 5, 6]);

    insert.mockClear();
    insert.mockRejectedValue(new Error("disk full"));
    await emitAuditEvent(event);
    expect(insert).toHaveBeenCalledOnce();
    vi.doUnmock("@nexus/db");
    vi.unstubAllEnvs();
  });
});

const PG_URL = process.env.NEXUS_TEST_POSTGRES_URL ?? "";
const DB_NAME = `nexus_audit_${process.pid}`;

describe.skipIf(!PG_URL)("emitAuditEvent on Postgres", () => {
  const url = new URL(PG_URL || "postgresql://unused");
  url.pathname = `/${DB_NAME}`;
  const before = process.env.DATABASE_URL;
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: PG_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${DB_NAME}`);
    process.env.DATABASE_URL = url.href;
    execFileSync(process.execPath, [path.resolve(import.meta.dirname, "../../src/migrate.ts")], {
      env: { ...process.env, DATABASE_URL: url.href },
    });
  }, 60_000);

  afterAll(async () => {
    process.env.DATABASE_URL = before;
    await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
    await admin.end();
  });

  it("keeps every concurrent event, including one whose entity is not a uuid", async () => {
    vi.resetModules();
    const { emitAuditEvent } = await import("../../src/lib/audit-emitter.ts");
    const event = (entityId: string, i: number) =>
      emitAuditEvent({ entityType: "t", entityId, action: "a", actor: "x", payload: { i } });
    await Promise.all([
      ...Array.from({ length: 40 }, (_, i) => event(randomUUID(), i)),
      event("security-posture", 40),
      event("a\0b", 41),
    ]);
    const client = new pg.Client({ connectionString: url.href });
    await client.connect();
    const { rows } = await client.query(
      `SELECT count(*)::int AS n, max(sequence)::int AS top,
              count(*) FILTER (WHERE payload->>'entity' = 'security-posture')::int AS named
         FROM audit_log`,
    );
    await client.end();
    expect(rows[0]).toEqual({ n: 42, top: 42, named: 1 });
  }, 60_000);
});

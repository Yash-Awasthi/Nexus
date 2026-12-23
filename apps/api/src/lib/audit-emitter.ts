// SPDX-License-Identifier: Apache-2.0
/**
 * audit-emitter — fire-and-forget helper for appending HMAC-chained audit entries.
 *
 * Chain algorithm (ADR-0010):
 *   payload_hash = SHA-256( JSON of payload, keys sorted at every level )
 *   chain_hash   = HMAC-SHA256(NEXUS_AUDIT_KEY, prev_chain_hash + payload_hash)
 *
 * Appends are serialized by a transaction-scoped advisory lock. A row lock on the latest entry
 * is not enough: a waiter resumes with the row it queued for, reuses its sequence and is dropped.
 *
 * This module is intentionally side-effect-free: it never throws. All errors
 * are caught and logged so a failing audit write never breaks the caller.
 */

import { createHash, createHmac } from "node:crypto";

import { db } from "@nexus/db";
import { auditLog, GENESIS_SENTINEL } from "@nexus/db/schema";
import { desc, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";

// ── Internal helpers ──────────────────────────────────────────────────────────

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, inner]) => [key, sortKeys(inner)]),
  );
}

/** Hash of what JSONB hands back, so a Date or an undefined field verifies after the round trip. */
export function payloadHash(payload: unknown): string {
  return sha256(JSON.stringify(sortKeys(JSON.parse(JSON.stringify(payload ?? null)))));
}

/** Entries written before nested fields were hashed: the key list also filtered nested objects. */
export function legacyPayloadHash(payload: unknown): string {
  return sha256(
    payload && typeof payload === "object"
      ? JSON.stringify(payload, Object.keys(payload).sort())
      : JSON.stringify(payload ?? null),
  );
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NO_ENTITY = "00000000-0000-0000-0000-000000000000";
export function chainHash(key: string, prevHash: string, pHash: string): string {
  return createHmac("sha256", key)
    .update(prevHash + pHash)
    .digest("hex");
}

// ── Public API ────────────────────────────────────────────────────────────────

interface AuditEventInput {
  entityType: string;
  entityId: string;
  action: string;
  actor: string;
  payload?: Record<string, unknown>;
}

// One append at a time per process; other processes are held off by the lock or the retry.
let tail: Promise<void> = Promise.resolve();

const MAX_ATTEMPTS = 12;

function sequenceTaken(err: unknown): boolean {
  for (let e = err as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === "23505") return true;
  }
  return false;
}

/**
 * Append one audit log entry. Fire-and-forget — never throws.
 *
 * @param event  The event to record.
 * @param logger Optional Fastify logger for error reporting.
 */
export async function emitAuditEvent(
  event: AuditEventInput,
  logger?: FastifyBaseLogger,
): Promise<void> {
  try {
    if (!process.env.DATABASE_URL) return;

    const auditKey = process.env.NEXUS_AUDIT_KEY ?? "nexus-dev-audit-key";

    // entity_id is a uuid column; an entity named by a word keeps its name in the payload.
    const named = !UUID.test(event.entityId);
    const entityId = named ? NO_ENTITY : event.entityId;
    // JSONB refuses NUL, and a refused insert would let anyone who can type one hide an action.
    const payload = JSON.parse(
      JSON.stringify(
        named ? { ...event.payload, entity: event.entityId } : (event.payload ?? null),
      ),
      (_key, value) => (typeof value === "string" ? value.replaceAll("\0", "") : value),
    );

    // Compute the next chain link against an executor (a transaction when the
    // driver supports one, otherwise the plain db handle). Without a lock a second
    // process can take the same sequence; the unique index refuses it and we retry.
    const appendWith = async (exec: typeof db, locked: boolean) => {
      if (locked)
        await exec.execute(sql`select pg_advisory_xact_lock(hashtext('nexus_audit_log'))`);
      const [latest] = await exec
        .select({ sequence: auditLog.sequence, chainHash: auditLog.chainHash })
        .from(auditLog)
        .orderBy(desc(auditLog.sequence))
        .limit(1);

      const nextSeq = (latest?.sequence ?? 0) + 1;
      const prevHash = latest?.chainHash ?? GENESIS_SENTINEL;
      const pHash = payloadHash(payload);
      const cHash = chainHash(auditKey, prevHash, pHash);

      await exec.insert(auditLog).values({
        sequence: nextSeq,
        entityType: event.entityType,
        entityId,
        action: event.action,
        actor: event.actor,
        payload,
        payloadHash: pHash,
        chainHash: cHash,
      });
    };

    const append = async () => {
      try {
        await db.transaction(async (tx) => appendWith(tx as unknown as typeof db, true));
      } catch (txErr) {
        // neon-http (and other transaction-less drivers) throw here — fall back to
        // a non-transactional append rather than dropping the audit entry.
        if (!(txErr as Error)?.message?.includes("transaction")) throw txErr;
        await appendWith(db, false);
      }
    };
    const run = tail.then(async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await append();
        } catch (err) {
          if (attempt === MAX_ATTEMPTS || !sequenceTaken(err)) throw err;
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 25 * attempt));
        }
      }
    });
    tail = run.catch(() => undefined);
    await run;
  } catch (err) {
    // Never propagate — audit failures must not break the caller's flow
    logger?.error({ err, event }, "audit-emitter: failed to write audit entry");
  }
}

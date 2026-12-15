// SPDX-License-Identifier: Apache-2.0
/**
 * Vitest global setup — runs before every test file's module graph is evaluated.
 *
 * §16.8 — hermetic `buildServer()`:
 *
 * 1. DATABASE_URL must be present before @nexus/db is imported (it calls
 *    createClient() at module scope and throws immediately if the var is
 *    missing). A non-reachable fake URL is enough — queries fail at runtime,
 *    but tests that don't exercise DB paths work without a real Postgres.
 *
 * 2. `pg` is stubbed with a no-op Pool. a route module may construct a
 *    Pg-backed store at MODULE SCOPE whenever DATABASE_URL is set (which this
 *    setup guarantees), firing an eager CREATE TABLE at import — against a
 *    fake URL that means a real connection attempt per test file (slow, and
 *    an unhandled-rejection source). The stub keeps every route-test file
 *    hermetic by default; a file that needs real pg behavior can re-mock or
 *    `vi.unmock("pg")` (hoisting means per-file mocks still win).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, vi } from "vite-plus/test";

// Without this, file-backed stores (jobs, the model cache) land in apps/api/data and a second
// run replays the first one's records. Files that need their own directory still set it.
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-api-test-"));
process.env.NEXUS_DATA_DIR = testDataDir;
afterAll(() => fs.rmSync(testDataDir, { recursive: true, force: true }));

// Prevent @nexus/db from throwing "DATABASE_URL is required" at import time.
// Tests that hit DB-backed routes will receive 500/502; tests targeting
// in-memory routes are unaffected.
if (!process.env.DATABASE_URL) {
  // Neon-shaped URL so NeonConnector/isNeonUrl checks pass at parse time.
  // No real connection is made during unit tests — queries fail at runtime
  // with ECONNREFUSED, not at import/construction time.
  process.env.DATABASE_URL =
    "postgresql://nexus_test:nexus_test@ep-test-abc123.us-east-2.aws.neon.tech/nexus_test?sslmode=require";
}

// The server always registers local Ollama, so a developer's running Ollama would answer tests
// that assert no model does; point it at a closed port and embed in process instead.
process.env.OLLAMA_BASE_URL ??= "http://127.0.0.1:9";
process.env.NEXUS_EMBED_PROVIDER ??= "fixed";

// requireAuth bypasses only while no key or JWT secret is configured. A machine or CI runner
// that exports one would turn every route test into a 401, so start unconfigured; the auth
// tests set these themselves.
for (const key of ["NEXUS_API_KEY", "NEXUS_JWT_SECRET", "NEXUS_JWT_PUBLIC_KEY"]) {
  delete process.env[key];
}
// A provider key in the developer's shell would let a real model answer a test that scripts its
// own driver, so the fallback chain starts empty; a test that wants a key sets it.
for (const key of Object.keys(process.env)) {
  if (/(_API_KEY|_API_TOKEN|_BOT_TOKEN|_REST_TOKEN)$/.test(key)) delete process.env[key];
}
for (const key of ["NEXUS_EXTRACT_MODEL", "ASSIST_MODEL"]) delete process.env[key];

vi.mock("pg", () => {
  // Plain functions, NOT vi.fn(): suites call vi.restoreAllMocks() in
  // afterEach, which strips vi.fn() implementations — and the PersistentStore
  // pool is module-scope, so a restored query() would return undefined and
  // blow up `.catch(...)` in every test after the first restore.
  const noopQuery = (): Promise<{ rows: never[]; rowCount: number }> =>
    Promise.resolve({ rows: [], rowCount: 0 });
  class FakePool {
    query = noopQuery;
    on = (): FakePool => this;
    end = (): Promise<void> => Promise.resolve();
    connect = (): Promise<{ query: typeof noopQuery; release: () => void }> =>
      Promise.resolve({ query: noopQuery, release: () => {} });
  }
  return { Pool: FakePool };
});

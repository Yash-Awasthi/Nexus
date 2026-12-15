// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vite-plus/test";

import { workerSkipReason } from "../src/run-mode.ts";

describe("workerSkipReason", () => {
  it("stays off the embedded database, which the API already holds", () => {
    expect(workerSkipReason({ DATABASE_URL: "pglite://.nexus/db" })).toMatch(/single-process/);
  });

  it("treats an unset DATABASE_URL as the embedded default", () => {
    expect(workerSkipReason({})).toMatch(/pglite/);
    expect(workerSkipReason({ DATABASE_URL: "" })).toMatch(/pglite/);
  });

  it("runs against a Postgres server, with or without Redis", () => {
    const server = "postgresql://nexus:pw@localhost:5432/nexus";
    expect(workerSkipReason({ DATABASE_URL: server })).toBeNull();
    expect(
      workerSkipReason({ DATABASE_URL: server, REDIS_URL: "redis://localhost:6379" }),
    ).toBeNull();
  });
});

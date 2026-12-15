// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { boardEnv, resolveOb } from "./board.mjs";

test("the board env defaults to the Nexus board and channel", () => {
  const env = boardEnv({});
  assert.equal(env.OB_URL, "http://127.0.0.1:4100");
  assert.equal(env.OB_CHANNEL, "nexus");
});

test("BOARD_URL and BOARD_CHANNEL feed ob, and explicit OB_* values win", () => {
  const fromApi = boardEnv({ BOARD_URL: "http://127.0.0.1:5100", BOARD_CHANNEL: "dev" });
  assert.equal(fromApi.OB_URL, "http://127.0.0.1:5100");
  assert.equal(fromApi.OB_CHANNEL, "dev");
  const explicit = boardEnv({ BOARD_URL: "http://a", OB_URL: "http://b", OB_CHANNEL: "c" });
  assert.equal(explicit.OB_URL, "http://b");
  assert.equal(explicit.OB_CHANNEL, "c");
});

test("OB_PATH is used when it exists and is not silently replaced when it does not", () => {
  const dir = mkdtempSync(join(tmpdir(), "ob-path-"));
  try {
    const binary = join(dir, "ob");
    writeFileSync(binary, "");
    assert.equal(resolveOb({ OB_PATH: binary }), binary);
    assert.equal(resolveOb({ OB_PATH: join(dir, "missing") }), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

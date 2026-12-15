// SPDX-License-Identifier: Apache-2.0
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import { startBridgeServer, type BridgeServer } from "../src/bridge.ts";

const TOKEN = "bridge-test-token-0123456789";
let bridge: BridgeServer;
let root: string;

beforeAll(async () => {
  delete process.env.NEXUS_BRIDGE_TOKEN;
  root = await fs.mkdtemp(path.join(os.tmpdir(), "nexus-bridge-"));
  bridge = await startBridgeServer({ token: TOKEN, port: 0, root, allowShell: false });
});
afterAll(async () => {
  await bridge.close();
  await fs.rm(root, { recursive: true, force: true });
});

const rpc = (body: string, token = TOKEN) =>
  fetch(`${bridge.url}/rpc`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body,
  });

describe("local bridge", () => {
  it("accepts the token it was started with, not only the env one", async () => {
    const res = await rpc(JSON.stringify({ tool: "list_projects", args: {} }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, tool: "list_projects" });
  });

  it("refuses any other token", async () => {
    expect((await rpc("{}", "wrong-token-0123456789")).status).toBe(401);
  });

  it("answers malformed JSON with 400 instead of a server error", async () => {
    const res = await rpc("{not json");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_json" });
  });

  it("rejects an oversized body promptly instead of hanging", async () => {
    const big = "x".repeat(10 * 1024 * 1024 + 1024);
    const res = await rpc(big).catch((err: unknown) => err);
    // The server may close the socket before the client finishes sending; either is a refusal.
    if (res instanceof Response) expect(res.status).toBe(413);
    else expect(res).toBeInstanceOf(Error);
  });
});

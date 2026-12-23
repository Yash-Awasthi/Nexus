// SPDX-License-Identifier: Apache-2.0
/**
 * Where an org agent's command runs on a production server: in a container that holds the agent's
 * directory and the variables it was given, never on the host. The last case starts a real
 * container and runs only with NEXUS_TEST_SANDBOX_IMAGE set to a built sandbox image.
 */
import type * as ChildProcess from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { AdapterContext } from "../../src/lib/org-runtime.ts";

const IMAGE = process.env.NEXUS_TEST_SANDBOX_IMAGE ?? "";
const spawned: { cmd: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
let real = false;

function fakeChild() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    pid: undefined,
  });
  setImmediate(() => {
    child.stdout.write("hi\n");
    child.emit("close", 0);
  });
  return child;
}
vi.mock("cross-spawn", async (original) => {
  const actual = (await original<{ default: typeof ChildProcess.spawn }>()).default;
  return {
    default: (cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv }) => {
      spawned.push({ cmd, args, env: opts.env });
      return real ? actual(cmd, args, opts as never) : fakeChild();
    },
  };
});
const docker = vi.hoisted(() => ({ up: true }));
vi.mock("@nexus/sandbox", async (original) => ({
  ...(await original<object>()),
  dockerAvailable: async () => docker.up,
}));

const { runAgentProcess } = await import("../../src/lib/org-cli-adapters.ts");

const ctx = (signal = new AbortController().signal) =>
  ({
    run: { id: "run1", ownerId: "alice" },
    agent: { id: "a1", name: "Dev", secretNames: [], adapterConfig: {} },
    company: { id: "c1", name: "Co" },
    task: { identifier: "CO-1", title: "Do it" },
    prompt: { system: "sys", user: "user" },
    signal,
    log: () => {},
  }) as unknown as AdapterContext;

let dir = "";
beforeEach(() => {
  spawned.length = 0;
  real = false;
  docker.up = true;
  // One fixed folder, emptied and kept: Docker Desktop records every folder it shares and
  // refuses to start once a recorded one is gone.
  dir = path.join(os.tmpdir(), "nexus-org-sbx");
  fs.mkdirSync(dir, { recursive: true });
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXUS_DESKTOP", "");
  vi.stubEnv("ALLOW_UNSANDBOXED_EXEC", "");
  vi.stubEnv("NEXUS_SANDBOX_IMAGE", "img");
  vi.stubEnv("NEXUS_JWT_SECRET", "server-only");
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const name of fs.readdirSync(dir)) {
    fs.rmSync(path.join(dir, name), { recursive: true, force: true });
  }
});
const run = (command: string, args: string[], network: "none" | "bridge" = "none") =>
  runAgentProcess(ctx(), command, args, dir, () => {}, network);

describe("an org agent's command in production", () => {
  it("runs in a container with only its directory and its own variables", async () => {
    expect(await run("make", ["it"])).toMatchObject({ code: 0, stdout: "hi\n" });
    const { cmd, args, env } = spawned[0]!;
    expect(cmd).toBe("docker");
    expect(args).toContain("--network=none");
    expect(args[args.indexOf("-v") + 1]).toBe(`${dir}:/workspace:rw`);
    expect(args.slice(args.indexOf("img"))).toEqual(["img", "make", "it"]);
    // Named, not valued: the value travels in the client's environment, off the process list.
    expect(args).toContain("--env=NEXUS_TASK_ID");
    expect(env.NEXUS_TASK_ID).toBe("CO-1");
    expect(args).toContain("--env=HOME=/workspace");
    expect(args.some((a) => a.startsWith("--env=PATH"))).toBe(false);
    expect(env.NEXUS_JWT_SECRET).toBeUndefined();
  });

  it("gives network only to the CLI agents", async () => {
    await run("claude", ["-p"], "bridge");
    expect(spawned[0]!.args).toContain("--network=bridge");
  });

  it("refuses without an image or without Docker, starting nothing", async () => {
    docker.up = false;
    await expect(run("make", [])).rejects.toThrow("Docker is not available");
    vi.stubEnv("NEXUS_SANDBOX_IMAGE", "");
    await expect(run("make", [])).rejects.toThrow("NEXUS_SANDBOX_IMAGE");
    expect(spawned).toEqual([]);
  });

  it("runs on the host in the desktop app, or when the operator allows it", async () => {
    for (const name of ["NEXUS_DESKTOP", "ALLOW_UNSANDBOXED_EXEC"]) {
      spawned.length = 0;
      vi.stubEnv(name, name === "NEXUS_DESKTOP" ? "1" : "true");
      await run("make", ["it"]);
      expect(spawned[0]).toMatchObject({ cmd: "make", args: ["it"] });
      vi.stubEnv(name, "");
    }
  });

  it.runIf(IMAGE.length > 0)(
    "does all that in a real container",
    async () => {
      real = true;
      vi.stubEnv("NEXUS_SANDBOX_IMAGE", IMAGE);
      const script =
        "cat > prompt.txt; echo $NEXUS_TASK_ID $HOME; test -e /var/run/docker.sock || echo no-socket; " +
        "(command -v curl >/dev/null && curl -m 3 -s https://example.com) || echo no-network";
      const res = await run("sh", ["-c", script]);
      expect(res).toMatchObject({ code: 0 });
      expect(res.stdout.trim().split("\n")).toEqual(["CO-1 /workspace", "no-socket", "no-network"]);
      expect(fs.readFileSync(path.join(dir, "prompt.txt"), "utf8")).toContain("user");
    },
    60_000,
  );
});

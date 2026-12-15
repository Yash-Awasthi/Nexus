// SPDX-License-Identifier: Apache-2.0
/**
 * The runner executes real child processes: what matters is what the code can
 * and cannot reach, which only running it shows.
 */
import { describe, it, expect } from "vite-plus/test";

import { runSandboxedNode, runUntrustedJs, STARTED } from "../../src/lib/untrusted-js.ts";

describe("runUntrustedJs", () => {
  it("returns console output and the completion value", async () => {
    const r = await runUntrustedJs('console.log("hi"); 6 * 7');
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("hi\n42");
  });

  it("cannot read files, spawn processes or open sockets", async () => {
    const fs = await runUntrustedJs('require("node:fs").readFileSync("package.json", "utf8")');
    expect(fs.exitCode).not.toBe(0);
    const cp = await runUntrustedJs('require("node:child_process").execSync("echo pwned")');
    expect(cp.exitCode).not.toBe(0);
    const net = await runUntrustedJs('require("node:net").connect(80, "127.0.0.1")');
    expect(net.stderr).toMatch(/network access is disabled/);
    for (const code of [
      'require("node:dns").lookup("example.com", () => {})',
      'require("node:dns").promises.resolve4("example.com")',
      'require("node:dgram").createSocket("udp4").send("x", 53, "127.0.0.1")',
    ]) {
      expect((await runUntrustedJs(code)).stderr).toMatch(/network access is disabled/);
    }
  });

  it("cannot signal another process or open a listening port", async () => {
    // The permission model leaves signals alone: this killed an outside process before the prelude lock.
    const { spawn } = await import("node:child_process");
    const victim = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], {
      stdio: "ignore",
    });
    try {
      for (const code of [
        `process.kill(${victim.pid}, "SIGKILL")`,
        `process._kill(${victim.pid}, 9)`,
        `process.kill = () => 0; process.kill(${victim.pid})`,
        `require("node:os").setPriority(${victim.pid}, 19)`,
      ]) {
        expect((await runUntrustedJs(code)).stderr).toMatch(/signalling other processes/);
      }
      expect(victim.exitCode === null && victim.signalCode === null).toBe(true);
      const listen = await runUntrustedJs('require("node:net").createServer().listen(0)');
      expect(listen.stderr).toMatch(/network access is disabled/);
    } finally {
      victim.kill();
    }
  });

  it("sees none of the server's environment", async () => {
    const r = await runUntrustedJs("JSON.stringify(Object.keys(process.env))");
    expect(r.stdout).toBe("[]");
  });

  it("stops code that runs too long", async () => {
    const r = await runUntrustedJs("while (true) {}", 500);
    expect(r.timedOut).toBe(true);
    expect(r.exitCode).toBe(124);
  });
});

describe("runUntrustedJs timeout", () => {
  it("lets code that runs well within the limit finish, and stops code that does not", async () => {
    // The margin absorbs a busy machine's process start and exit, which the limit does not cover.
    const r = await runUntrustedJs(
      "const t = Date.now(); while (Date.now() - t < 400) {} 6 * 7",
      1_000,
    );
    expect(r.timedOut).toBe(false);
    expect(r.stdout).toBe("42");
    const spin = await runUntrustedJs("for (;;) {}", 300);
    expect(spin.timedOut).toBe(true);
  });
});

describe("start-up deadline", () => {
  const slowStart = (ms: number) =>
    `setTimeout(() => process.stderr.write(${JSON.stringify(STARTED)}), ${ms});`;

  it("waits as long as the caller allows for the runner to start", async () => {
    // 15 s, not 5: a full-suite run on a loaded machine spends several seconds just
    // starting the child Node, and a budget that covers only the 1.5 s delay fails there.
    const r = await runSandboxedNode([], slowStart(1500), "", 5_000, [], 15_000);
    expect(r.timedOut).toBe(false);
  });

  it("says the runner never started, not that the code ran too long", async () => {
    const r = await runSandboxedNode([], slowStart(3000), "", 5_000, [], 1_000);
    expect(r.timedOut).toBe(true);
    expect(r.stderr).toMatch(/did not start within 1s/);
  });
});

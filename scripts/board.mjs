#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Runs the Open-Board CLI (`ob`), an external tool installed with `pnpm board:install`.
//
// `ob` is looked up in OB_PATH, then PATH, then `$(go env GOPATH)/bin`, so no machine path is
// committed. BOARD_URL and BOARD_CHANNEL (what apps/api reads) also feed OB_URL and OB_CHANNEL,
// so the API, the CLI and the MCP server always talk to the same board.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const INSTALL = "go install github.com/Yash-Awasthi/open-board/cmd/ob@latest";
const exe = process.platform === "win32" ? ".exe" : "";

function runs(binary) {
  return spawnSync(binary, ["version"], { stdio: "ignore", windowsHide: true }).status === 0;
}

/** The `ob` binary to run, or null when it is not installed. */
export function resolveOb(env = process.env) {
  if (env.OB_PATH) return existsSync(env.OB_PATH) ? env.OB_PATH : null;
  if (runs(`ob${exe}`)) return `ob${exe}`;
  const gopath = spawnSync("go", ["env", "GOPATH"], { encoding: "utf8", windowsHide: true });
  if (gopath.status === 0) {
    const candidate = join(gopath.stdout.trim(), "bin", `ob${exe}`);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Environment for `ob`, defaulted from the variables Nexus already uses. */
export function boardEnv(env = process.env) {
  return {
    ...env,
    OB_URL: env.OB_URL || env.BOARD_URL || "http://127.0.0.1:4100",
    OB_CHANNEL: env.OB_CHANNEL || env.BOARD_CHANNEL || "nexus",
  };
}

/** Starts `ob` with args, forwarding stdio and the exit status. */
export function runOb(args) {
  const binary = resolveOb();
  if (!binary) {
    console.error(
      `open-board: \`ob\` was not found (OB_PATH, PATH, GOPATH/bin).\n` +
        `Install it with \`pnpm board:install\` (${INSTALL}), or set OB_PATH to a built binary.`,
    );
    process.exit(1);
  }
  const child = spawn(binary, args, { cwd: repo, env: boardEnv(), stdio: "inherit" });
  child.on("error", (error) => {
    console.error(`open-board: could not start ${binary}: ${error.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  if (args[0] === "install") {
    const result = spawnSync("go", ["install", INSTALL.split(" ").at(-1)], { stdio: "inherit" });
    if (result.error) console.error(`open-board: Go 1.27+ is required: ${result.error.message}`);
    process.exit(result.status ?? 1);
  }
  runOb(args);
}

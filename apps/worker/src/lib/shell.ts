// SPDX-License-Identifier: Apache-2.0
/**
 * Portable shell invocation for worker-side child processes.
 *
 * Single owner (the one-owner rule): every worker spawn of a user/operator
 * command goes through `shellInvocation` — agent-tools.ts imports it here
 * since the consolidation pass (its former inline copy was removed). Do not
 * add a second copy.
 *
 * Worker handlers previously hardcoded `/bin/sh`, which ENOENTs on Windows
 * (spawn ENOENT −4058): WorkspaceManager/WorkspaceRunner were unusable on a
 * Windows host. On win32 commands run through cmd.exe (`/d /s /c`) — verified
 * in agent-tools: node serializes the arg, so the raw command runs exactly,
 * and /d skips autorun scripts.
 */
import { spawn, type ChildProcess } from "node:child_process";

/**
 * `platform` is where the shell runs: a Docker sandbox is Linux whatever the host is. On win32 the
 * command goes to cmd.exe verbatim, wrapped once for /s, as node's own `shell: true` does; without
 * verbatim, node escapes inner quotes as \" and cmd runs a different command.
 */
export function shellInvocation(
  command: string,
  platform: NodeJS.Platform = process.platform,
): { file: string; args: string[]; verbatim: boolean } {
  if (platform === "win32") {
    return {
      file: process.env.ComSpec ?? "cmd.exe",
      args: ["/d", "/s", "/c", `"${command}"`],
      verbatim: true,
    };
  }
  return { file: "/bin/sh", args: ["-c", command], verbatim: false };
}

/**
 * spawn() a shell command through the portable shell pick. On POSIX it leads its own process
 * group, so `signalTree` reaches everything the shell started, not just the shell.
 */
export function spawnShell(
  command: string,
  opts: { cwd?: string; env?: NodeJS.ProcessEnv },
): ChildProcess {
  const { file, args, verbatim } = shellInvocation(command);
  return spawn(file, args, {
    ...opts,
    windowsVerbatimArguments: verbatim,
    detached: process.platform !== "win32",
  });
}

/**
 * Signal a shell and every process it started; signalling only the shell leaves a dev server
 * holding its ports. POSIX needs the child spawned detached (its own group).
 */
export function signalTree(child: ChildProcess, signal: "SIGHUP" | "SIGKILL"): void {
  if (child.pid === undefined) return;
  if (process.platform === "win32") {
    const args = ["/pid", String(child.pid), "/T", ...(signal === "SIGKILL" ? ["/F"] : [])];
    spawn("taskkill", args, { stdio: "ignore", windowsHide: true }).on("error", () =>
      child.kill(signal),
    );
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

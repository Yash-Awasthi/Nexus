// SPDX-License-Identifier: Apache-2.0
/**
 * Where untrusted code runs on this deployment. The container is preferred: it has every
 * language and real toolchains. A hosted site or a desktop without Docker still has the
 * permission-locked child process, which runs JavaScript and Python. Nothing else runs there.
 */
import {
  dockerAvailable,
  executeCode,
  resolveUntrustedRunner,
  type SandboxLanguage,
  type SandboxResult,
} from "@nexus/sandbox";

import { runUntrustedJs } from "./untrusted-js.ts";
import { runUntrustedPython } from "./untrusted-python.ts";

const LOCKED = { javascript: runUntrustedJs, python: runUntrustedPython } as const;

const isLocked = (language: SandboxLanguage): language is keyof typeof LOCKED =>
  Object.hasOwn(LOCKED, language);

export const sandboxImageConfigured = (): boolean => !!process.env.NEXUS_SANDBOX_IMAGE;

export async function runUntrustedCode(
  language: SandboxLanguage,
  code: string,
  timeoutMs: number,
): Promise<SandboxResult> {
  if (isLocked(language) && !(sandboxImageConfigured() && (await dockerAvailable()))) {
    const r = await LOCKED[language](code, timeoutMs);
    return {
      ok: r.exitCode === 0 && !r.timedOut,
      stdout: r.stdout,
      stderr: r.stderr,
      exitCode: r.exitCode,
      timedOut: r.timedOut,
      durationMs: r.durationMs,
      language,
    };
  }
  const result = await executeCode(
    { taskType: "sandbox.execute", language, code, timeoutMs },
    await resolveUntrustedRunner(),
  );
  // Only a run that never started carries `error`.
  return result.error
    ? {
        ...result,
        error: `${language} code needs Docker and NEXUS_SANDBOX_IMAGE on this server; JavaScript and Python run without them (${result.error})`,
      }
    : result;
}

# @nexus/sandbox

## 0.1.0

### Minor Changes

- 56d9bb8: In production, commands an agent starts run in a container instead of on the server.

  - Org agents (shell, Claude Code, Codex, Gemini CLI, OpenCode), the coding agent's `run_command` and a workspace's `.nexus` setup and archive scripts use `NEXUS_SANDBOX_IMAGE` with only the agent's directory mounted. Without the image or Docker they refuse. This also stops a repository's own `core.fsmonitor` from running a program on the server through an auto-allowed `git status`.
  - Only the CLI agents get network. Extend the image with the ones you use; their logins live in the agent's directory.
  - A workspace's `run` script no longer starts in production.
  - **To keep the old behaviour**, set `ALLOW_UNSANDBOXED_EXEC=true`. The desktop app and development are unchanged.

### Patch Changes

- b2b7500: The hosted site and the desktop app now do what they offer without Docker.

  - JavaScript and Python skills run in the permission-locked sandbox when there is no container; they always failed there before. Other languages are still refused rather than run on the host.
  - With Docker and `NEXUS_SANDBOX_IMAGE`, the server runs Go, Rust, Ruby, TypeScript and Bash itself, and the desktop app passes the setting on.
  - The sandbox page disables languages this server cannot run.
  - `/status` no longer reports "degraded" where nothing uses Docker.
  - Browser automation says there is no browser when there is none, instead of failing mid-run.
  - A request without a body gets a 400 from the field checks instead of a 500.
  - Go programs finish in the sandbox: the image carries a compiled standard library, which used to be rebuilt every run until the time limit.

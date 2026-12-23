---
"@nexus/sandbox": minor
"@nexus/worker": minor
"@nexus/api": minor
---

In production, commands an agent starts run in a container instead of on the server.

- Org agents (shell, Claude Code, Codex, Gemini CLI, OpenCode), the coding agent's `run_command` and a workspace's `.nexus` setup and archive scripts use `NEXUS_SANDBOX_IMAGE` with only the agent's directory mounted. Without the image or Docker they refuse. This also stops a repository's own `core.fsmonitor` from running a program on the server through an auto-allowed `git status`.
- Only the CLI agents get network. Extend the image with the ones you use; their logins live in the agent's directory.
- A workspace's `run` script no longer starts in production.
- **To keep the old behaviour**, set `ALLOW_UNSANDBOXED_EXEC=true`. The desktop app and development are unchanged.

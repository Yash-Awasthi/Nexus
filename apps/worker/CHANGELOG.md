# @nexus/worker

## 0.1.0

### Minor Changes

- 9a1db26: Remove `@nexus/pipeline-signal`; its code and tests now live in `apps/worker/src/lib/pipeline-signal`, unchanged. The worker was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 56d9bb8: In production, commands an agent starts run in a container instead of on the server.

  - Org agents (shell, Claude Code, Codex, Gemini CLI, OpenCode), the coding agent's `run_command` and a workspace's `.nexus` setup and archive scripts use `NEXUS_SANDBOX_IMAGE` with only the agent's directory mounted. Without the image or Docker they refuse. This also stops a repository's own `core.fsmonitor` from running a program on the server through an auto-allowed `git status`.
  - Only the CLI agents get network. Extend the image with the ones you use; their logins live in the agent's directory.
  - A workspace's `run` script no longer starts in production.
  - **To keep the old behaviour**, set `ALLOW_UNSANDBOXED_EXEC=true`. The desktop app and development are unchanged.

### Patch Changes

- 0217984: A Postgres restart no longer ends the API or worker: the shared pool and the browser-task pool now handle the loss of an idle connection.
- 0217984: Job queues honour `rediss://` and the username in `REDIS_URL`. They connected without TLS before, so a managed Redis could not run queued work.
- e42be1b: An ingested event now becomes exactly one signal, and that signal keeps the event's owner.

  - The queue job and the fallback poller both claim the event and insert its signal in a single statement, so a retry, a race between them, or several workers no longer produce duplicates. It stays atomic on Neon's HTTP driver, which has no transactions.
  - Signals created by the poller used to have no owner, which hid them from the account that sent the event. They now carry `ownerId`.
  - `ISignalSink.create` may return `null` when another consumer already promoted the event; `SignalProcessor` skips it without publishing.

- Updated dependencies [0217984]
- Updated dependencies [b2b7500]
- Updated dependencies [67634df]
- Updated dependencies [0217984]
- Updated dependencies [a716722]
- Updated dependencies [56d9bb8]
- Updated dependencies [5964404]
  - @nexus/db@0.1.1
  - @nexus/sandbox@0.1.0
  - @nexus/stealth-browser@0.1.1
  - @nexus/agent-core@0.1.2
  - @nexus/browser-automation@0.1.2

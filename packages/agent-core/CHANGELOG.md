# @nexus/agent-core

## 0.1.2

### Patch Changes

- 67634df: Closes three ways past the exec gate, the worst of which let any account on a shared server run commands on its host.

  - Built-in read-only commands no longer run unasked once an argument makes them write or execute: `find -exec/-delete/-fprint*`, `rg --pre/--hostname-bin`, `git -c/--output/--ext-diff`. An allow rule, built-in or `NEXUS_EXEC_ALLOW`, now covers only actions whose arguments start with its own, so `git:status` no longer allows `git -c core.fsmonitor=… status`. Deny rules still match their arguments anywhere.
  - On a shared server, an org agent's process adapters (shell and the CLI agents) and skills start a host process only when the org's owner is an admin; a member's agent is refused before any allow rule is read. `POST /api/v1/agent/run` gets the same ordering: the admin check now comes before the policy's allow.
  - Sandboxed JavaScript and Python could signal any process their user owns, including the API that started them. `process.kill`, `process._kill` and `os.setPriority` are locked in the sandbox prelude, and so is `net.Server.listen`.

- 0217984: Job queues honour `rediss://` and the username in `REDIS_URL`. They connected without TLS before, so a managed Redis could not run queued work.
- a716722: Sandboxed JavaScript and Python work again on Windows with recent Node 26 releases, where the first use of `crypto` failed with `entropy source strength too weak`.

## 0.1.1

### Patch Changes

- Updated dependencies [481f552]
  - @nexus/lsp@0.2.0

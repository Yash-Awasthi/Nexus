# @nexus/api

## 0.2.0

### Minor Changes

- 12024b8: Remove `@nexus/adaptive-scraper`; its code and tests now live in `apps/api/src/lib/adaptive-scraper`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- a2f3f6a: Remove `@nexus/admin-gateway`; its code and tests now live in `apps/api/src/lib/admin-gateway`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 128b049: Remove `@nexus/auth`; its code and tests now live in `apps/api/src/lib/auth`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 6ed58a4: Remove `@nexus/bots`; its code and tests now live in `apps/api/src/lib/bots`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- f46eeeb: Remove `@nexus/code-repl`; its code and tests now live in `apps/api/src/lib/code-repl`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- d3e6732: Remove `@nexus/exec-policy`; its code and tests now live in `apps/api/src/lib/exec-policy`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 5172dfd: Remove `@nexus/feature-flags`; its code and tests now live in `apps/api/src/lib/feature-flags`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 3ed6540: Remove `@nexus/gateway`; its code and tests now live in `apps/api/src/lib/gateway`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 876a7a8: Remove `@nexus/hooks`; its code and tests now live in `apps/api/src/lib/hooks`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- e38c70e: Remove `@nexus/kv`; its code and tests now live in `apps/api/src/lib/kv`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 0e2a198: Remove `@nexus/llm-accounts`; its code and tests now live in `apps/api/src/lib/llm-accounts`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- f587179: Remove `@nexus/llm-cache`; its code and tests now live in `apps/api/src/lib/llm-cache`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 5466404: Remove `@nexus/llm-oauth`; its code and tests now live in `apps/api/src/lib/llm-oauth`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 4cca618: Remove `@nexus/llm-tracer`; its code and tests now live in `apps/api/src/lib/llm-tracer`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 80db548: Remove `@nexus/mail-ingest`; its code and tests now live in `apps/api/src/lib/mail-ingest`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 63a41db: Remove `@nexus/researcher`; its code and tests now live in `apps/api/src/lib/researcher`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 967a3f7: Remove `@nexus/rlhf-pipeline`; its code and tests now live in `apps/api/src/lib/rlhf-pipeline`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- b157de2: Remove `@nexus/search-orchestrator`; its code and tests now live in `apps/api/src/lib/search-orchestrator`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.
- 15a5075: Several API replicas can share one Postgres. Each store write is announced with `NOTIFY` so the others re-read the row, and one replica, holding an advisory lock, fires schedules, runs org agents, delivers webhooks and exports the audit log. Behind a transaction pooler set `DATABASE_URL_DIRECT`; see runbook §5.1.
- 56d9bb8: In production, commands an agent starts run in a container instead of on the server.

  - Org agents (shell, Claude Code, Codex, Gemini CLI, OpenCode), the coding agent's `run_command` and a workspace's `.nexus` setup and archive scripts use `NEXUS_SANDBOX_IMAGE` with only the agent's directory mounted. Without the image or Docker they refuse. This also stops a repository's own `core.fsmonitor` from running a program on the server through an auto-allowed `git status`.
  - Only the CLI agents get network. Extend the image with the ones you use; their logins live in the agent's directory.
  - A workspace's `run` script no longer starts in production.
  - **To keep the old behaviour**, set `ALLOW_UNSANDBOXED_EXEC=true`. The desktop app and development are unchanged.

### Patch Changes

- 25df558: Audit entries are no longer lost, and nested fields are tamper-evident.

  - Concurrent events took the same sequence number and all but one were dropped (32 of 40 in a test on Postgres). Appends are now serialized by an advisory lock, with a retry where the driver has no transactions.
  - Events about something named by a word rather than a uuid, and events containing a NUL character, were always dropped.
  - The payload hash skipped nested fields. New entries hash all of them; `/audit/verify` still accepts entries written before.
  - A refused budget change is no longer recorded as if it had happened.

- b2b7500: The hosted site and the desktop app now do what they offer without Docker.

  - JavaScript and Python skills run in the permission-locked sandbox when there is no container; they always failed there before. Other languages are still refused rather than run on the host.
  - With Docker and `NEXUS_SANDBOX_IMAGE`, the server runs Go, Rust, Ruby, TypeScript and Bash itself, and the desktop app passes the setting on.
  - The sandbox page disables languages this server cannot run.
  - `/status` no longer reports "degraded" where nothing uses Docker.
  - Browser automation says there is no browser when there is none, instead of failing mid-run.
  - A request without a body gets a 400 from the field checks instead of a 500.
  - Go programs finish in the sandbox: the image carries a compiled standard library, which used to be rebuilt every run until the time limit.

- 67634df: Closes three ways past the exec gate, the worst of which let any account on a shared server run commands on its host.

  - Built-in read-only commands no longer run unasked once an argument makes them write or execute: `find -exec/-delete/-fprint*`, `rg --pre/--hostname-bin`, `git -c/--output/--ext-diff`. An allow rule, built-in or `NEXUS_EXEC_ALLOW`, now covers only actions whose arguments start with its own, so `git:status` no longer allows `git -c core.fsmonitor=… status`. Deny rules still match their arguments anywhere.
  - On a shared server, an org agent's process adapters (shell and the CLI agents) and skills start a host process only when the org's owner is an admin; a member's agent is refused before any allow rule is read. `POST /api/v1/agent/run` gets the same ordering: the admin check now comes before the policy's allow.
  - Sandboxed JavaScript and Python could signal any process their user owns, including the API that started them. `process.kill`, `process._kill` and `os.setPriority` are locked in the sandbox prelude, and so is `net.Server.listen`.

- 558d54f: A JSON `null` body, a NUL character in an id or query, and graph sync rows without an id answer 400 instead of 500.
- 0217984: Job queues honour `rediss://` and the username in `REDIS_URL`. They connected without TLS before, so a managed Redis could not run queued work.
- 2290664: Signing in through Google, GitHub, Slack, OIDC or SAML as a deactivated account now answers 403 `account_disabled`, and the login page says the account was deactivated. It used to fail with a 500 from the unique email.

  - Two sign-ups racing for one address get 409 `email_taken` instead of a 500.

- 5964404: A name clash on an MCP server answers 409 `name_taken` instead of a 500, and so does a workspace slug lost to a race.

  - Drizzle wraps the database error, so the old message match never fired; `isUniqueViolation` follows the `cause` chain to SQLSTATE 23505. Renaming an MCP server onto another of yours is covered too.
  - The schema now declares four indexes as partial, as the migrations built them (`workspaces_slug_udx`, both idempotency keys, `memory_entries_user_id_idx`), so drizzle-kit no longer sees drift. A test now fails on any table, column, nullability or index that differs between the two.
  - The cross-account test also checks that another account's list never shows your item, and that every nested route under an item refuses another account.

- Updated dependencies [0217984]
- Updated dependencies [b2b7500]
- Updated dependencies [9a1db26]
- Updated dependencies [67634df]
- Updated dependencies [0217984]
- Updated dependencies [a716722]
- Updated dependencies [56d9bb8]
- Updated dependencies [e42be1b]
- Updated dependencies [5964404]
  - @nexus/db@0.1.1
  - @nexus/worker@0.1.0
  - @nexus/sandbox@0.1.0
  - @nexus/stealth-browser@0.1.1
  - @nexus/agent-core@0.1.2
  - @nexus/billing@0.1.1
  - @nexus/browser-automation@0.1.2

## 0.1.0

### Minor Changes

- e732c30: Ship the desktop installer, signed update feed and rollback, and make the LSP
  client report per-language availability from `PATH`.

  - `apps/desktop/electron-builder.yml` builds the per-user NSIS installer and the
    hardened-runtime dmg; the release workflow signs them and publishes
    `SHA256SUMS`, an SBOM and a signed update manifest on a `v*` tag.
  - `apps/desktop/src/updater.ts` requires an Ed25519 signature over the manifest,
    verifies each artifact's sha256 while streaming, stages it under the app data
    directory, re-hashes it before running on quit, and restores the previous
    verified installer once if the new build fails `/health/ready`.
  - `apps/api/src/lib/lsp.ts` resolves each configured server command on `PATH`
    (with `PATHEXT` on Windows) and names the variable to set when it is missing,
    instead of assuming a non-empty command means the binary exists.

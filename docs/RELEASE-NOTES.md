<!-- verified: 193a3ea 2026-12-24 -->

# Release notes

What is in the next release, generated from the changesets in this repository. Every change that touches a
published package carries one — `pnpm changeset` writes it, `commitlint` and CI make sure it is not forgotten — and
this page is that set, in order, with the bump each change asks for.

The block below is generated and checked: `pnpm release:notes` rewrites it, `pnpm release:notes:check` fails when
the committed block no longer matches the changesets on disk. Edit the changesets, not this page.

Version numbers and dates are deliberately absent. This is the _pending_ set, so a number here would be wrong after
the next commit; the changelog that ships with a tag is written by `@changesets/cli` at release time.

Releases are cut from `master`:

```bash
pnpm changeset version      # consume the changesets, bump versions, update CHANGELOGs
pnpm install                # lockfile follows the versions
git commit -am "chore(release): version packages"
```

The support matrix for each release — Node versions, operating systems, container base, model backends — is
`docs/SUPPORT-MATRIX.md`, and it is checked against the build in CI rather than maintained by hand.

<!-- release-notes:start -->

**32 changeset(s) pending**, affecting 9 package(s): `@nexus/agent-core` (patch), `@nexus/api` (minor), `@nexus/cli` (patch), `@nexus/db` (patch), `@nexus/desktop` (patch), `@nexus/sandbox` (minor), `@nexus/stealth-browser` (patch), `@nexus/ui` (patch), `@nexus/worker` (minor)

### audit-no-lost-events — patch

Audit entries are no longer lost, and nested fields are tamper-evident.

- Concurrent events took the same sequence number and all but one were dropped (32 of 40 in a test on Postgres). Appends are now serialized by an advisory lock, with a retry where the driver has no transactions.
- Events about something named by a word rather than a uuid, and events containing a NUL character, were always dropped.
- The payload hash skipped nested fields. New entries hash all of them; `/audit/verify` still accepts entries written before.
- A refused budget change is no longer recorded as if it had happened.

### db-idle-connection — patch

A Postgres restart no longer ends the API or worker: the shared pool and the browser-task pool now handle the loss of an idle connection.

### doctor-reads-env — patch

`nexus doctor` reads the checkout's `.env`, and reports which model keys are set.

### features-without-docker — patch

The hosted site and the desktop app now do what they offer without Docker.

- JavaScript and Python skills run in the permission-locked sandbox when there is no container; they always failed there before. Other languages are still refused rather than run on the host.
- With Docker and `NEXUS_SANDBOX_IMAGE`, the server runs Go, Rust, Ruby, TypeScript and Bash itself, and the desktop app passes the setting on.
- The sandbox page disables languages this server cannot run.
- `/status` no longer reports "degraded" where nothing uses Docker.
- Browser automation says there is no browser when there is none, instead of failing mid-run.
- A request without a body gets a 400 from the field checks instead of a 500.
- Go programs finish in the sandbox: the image carries a compiled standard library, which used to be rebuilt every run until the time limit.

### fold-adaptive-scraper — minor

Remove `@nexus/adaptive-scraper`; its code and tests now live in `apps/api/src/lib/adaptive-scraper`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-admin-gateway — minor

Remove `@nexus/admin-gateway`; its code and tests now live in `apps/api/src/lib/admin-gateway`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-auth — minor

Remove `@nexus/auth`; its code and tests now live in `apps/api/src/lib/auth`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-bots — minor

Remove `@nexus/bots`; its code and tests now live in `apps/api/src/lib/bots`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-code-repl — minor

Remove `@nexus/code-repl`; its code and tests now live in `apps/api/src/lib/code-repl`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-exec-policy — minor

Remove `@nexus/exec-policy`; its code and tests now live in `apps/api/src/lib/exec-policy`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-feature-flags — minor

Remove `@nexus/feature-flags`; its code and tests now live in `apps/api/src/lib/feature-flags`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-gateway — minor

Remove `@nexus/gateway`; its code and tests now live in `apps/api/src/lib/gateway`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-hooks — minor

Remove `@nexus/hooks`; its code and tests now live in `apps/api/src/lib/hooks`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-kv — minor

Remove `@nexus/kv`; its code and tests now live in `apps/api/src/lib/kv`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-llm-accounts — minor

Remove `@nexus/llm-accounts`; its code and tests now live in `apps/api/src/lib/llm-accounts`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-llm-cache — minor

Remove `@nexus/llm-cache`; its code and tests now live in `apps/api/src/lib/llm-cache`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-llm-oauth — minor

Remove `@nexus/llm-oauth`; its code and tests now live in `apps/api/src/lib/llm-oauth`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-llm-tracer — minor

Remove `@nexus/llm-tracer`; its code and tests now live in `apps/api/src/lib/llm-tracer`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-mail-ingest — minor

Remove `@nexus/mail-ingest`; its code and tests now live in `apps/api/src/lib/mail-ingest`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-pipeline-signal — minor

Remove `@nexus/pipeline-signal`; its code and tests now live in `apps/worker/src/lib/pipeline-signal`, unchanged. The worker was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-researcher — minor

Remove `@nexus/researcher`; its code and tests now live in `apps/api/src/lib/researcher`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-rlhf-pipeline — minor

Remove `@nexus/rlhf-pipeline`; its code and tests now live in `apps/api/src/lib/rlhf-pipeline`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### fold-search-orchestrator — minor

Remove `@nexus/search-orchestrator`; its code and tests now live in `apps/api/src/lib/search-orchestrator`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

### host-exec-lockdown — patch

Closes three ways past the exec gate, the worst of which let any account on a shared server run commands on its host.

- Built-in read-only commands no longer run unasked once an argument makes them write or execute: `find -exec/-delete/-fprint*`, `rg --pre/--hostname-bin`, `git -c/--output/--ext-diff`. An allow rule, built-in or `NEXUS_EXEC_ALLOW`, now covers only actions whose arguments start with its own, so `git:status` no longer allows `git -c core.fsmonitor=… status`. Deny rules still match their arguments anywhere.
- On a shared server, an org agent's process adapters (shell and the CLI agents) and skills start a host process only when the org's owner is an admin; a member's agent is refused before any allow rule is read. `POST /api/v1/agent/run` gets the same ordering: the admin check now comes before the policy's allow.
- Sandboxed JavaScript and Python could signal any process their user owns, including the API that started them. `process.kill`, `process._kill` and `os.setPriority` are locked in the sandbox prelude, and so is `net.Server.listen`.

### malformed-input-400 — patch

A JSON `null` body, a NUL character in an id or query, and graph sync rows without an id answer 400 instead of 500.

### multi-replica-api — minor

Several API replicas can share one Postgres. Each store write is announced with `NOTIFY` so the others re-read the row, and one replica, holding an advisory lock, fires schedules, runs org agents, delivers webhooks and exports the audit log. Behind a transaction pooler set `DATABASE_URL_DIRECT`; see runbook §5.1.

### redis-tls-queues — patch

Job queues honour `rediss://` and the username in `REDIS_URL`. They connected without TLS before, so a managed Redis could not run queued work.

### sandbox-windows-entropy — patch

Sandboxed JavaScript and Python work again on Windows with recent Node 26 releases, where the first use of `crypto` failed with `entropy source strength too weak`.

### sandboxed-agent-commands — minor

In production, commands an agent starts run in a container instead of on the server.

- Org agents (shell, Claude Code, Codex, Gemini CLI, OpenCode), the coding agent's `run_command` and a workspace's `.nexus` setup and archive scripts use `NEXUS_SANDBOX_IMAGE` with only the agent's directory mounted. Without the image or Docker they refuse. This also stops a repository's own `core.fsmonitor` from running a program on the server through an auto-allowed `git status`.
- Only the CLI agents get network. Extend the image with the ones you use; their logins live in the agent's directory.
- A workspace's `run` script no longer starts in production.
- **To keep the old behaviour**, set `ALLOW_UNSANDBOXED_EXEC=true`. The desktop app and development are unchanged.

### signal-once — patch

An ingested event now becomes exactly one signal, and that signal keeps the event's owner.

- The queue job and the fallback poller both claim the event and insert its signal in a single statement, so a retry, a race between them, or several workers no longer produce duplicates. It stays atomic on Neon's HTTP driver, which has no transactions.
- Signals created by the poller used to have no owner, which hid them from the account that sent the event. They now carry `ownerId`.
- `ISignalSink.create` may return `null` when another consumer already promoted the event; `SignalProcessor` skips it without publishing.

### sso-deactivated — patch

Signing in through Google, GitHub, Slack, OIDC or SAML as a deactivated account now answers 403 `account_disabled`, and the login page says the account was deactivated. It used to fail with a 500 from the unique email.

- Two sign-ups racing for one address get 409 `email_taken` instead of a 500.

### unique-name-409 — patch

A name clash on an MCP server answers 409 `name_taken` instead of a 500, and so does a workspace slug lost to a race.

- Drizzle wraps the database error, so the old message match never fired; `isUniqueViolation` follows the `cause` chain to SQLSTATE 23505. Renaming an MCP server onto another of yours is covered too.
- The schema now declares four indexes as partial, as the migrations built them (`workspaces_slug_udx`, both idempotency keys, `memory_entries_user_id_idx`), so drizzle-kit no longer sees drift. A test now fails on any table, column, nullability or index that differs between the two.
- The cross-account test also checks that another account's list never shows your item, and that every nested route under an item refuses another account.

<!-- release-notes:end -->

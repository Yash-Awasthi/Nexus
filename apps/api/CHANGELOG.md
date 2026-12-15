# @nexus/api

## 0.1.1

### Patch Changes

- 67634df: Closes three ways past the exec gate, the worst of which let any account on a shared server run commands on its host.

  - Built-in read-only commands no longer run unasked once an argument makes them write or execute: `find -exec/-delete/-fprint*`, `rg --pre/--hostname-bin`, `git -c/--output/--ext-diff`. An allow rule, built-in or `NEXUS_EXEC_ALLOW`, now covers only actions whose arguments start with its own, so `git:status` no longer allows `git -c core.fsmonitor=… status`. Deny rules still match their arguments anywhere.
  - On a shared server, an org agent's process adapters (shell and the CLI agents) and skills start a host process only when the org's owner is an admin; a member's agent is refused before any allow rule is read. `POST /api/v1/agent/run` gets the same ordering: the admin check now comes before the policy's allow.
  - Sandboxed JavaScript and Python could signal any process their user owns, including the API that started them. `process.kill`, `process._kill` and `os.setPriority` are locked in the sandbox prelude, and so is `net.Server.listen`.

- 2290664: Signing in through Google, GitHub, Slack, OIDC or SAML as a deactivated account now answers 403 `account_disabled`, and the login page says the account was deactivated. It used to fail with a 500 from the unique email.

  - Two sign-ups racing for one address get 409 `email_taken` instead of a 500.

- 5964404: A name clash on an MCP server answers 409 `name_taken` instead of a 500, and so does a workspace slug lost to a race.

  - Drizzle wraps the database error, so the old message match never fired; `isUniqueViolation` follows the `cause` chain to SQLSTATE 23505. Renaming an MCP server onto another of yours is covered too.
  - The schema now declares four indexes as partial, as the migrations built them (`workspaces_slug_udx`, both idempotency keys, `memory_entries_user_id_idx`), so drizzle-kit no longer sees drift. A test now fails on any table, column, nullability or index that differs between the two.
  - The cross-account test also checks that another account's list never shows your item, and that every nested route under an item refuses another account.

- Updated dependencies [67634df]
- Updated dependencies [e42be1b]
- Updated dependencies [5964404]
  - @nexus/exec-policy@0.2.0
  - @nexus/agent-core@0.1.2
  - @nexus/worker@0.0.1
  - @nexus/db@0.1.1
  - @nexus/browser-automation@0.1.2
  - @nexus/billing@0.1.1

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

<!-- verified: 8065a84 2026-11-25 -->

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

**3 changeset(s) pending**, affecting 5 package(s): `@nexus/api` (patch), `@nexus/db` (patch), `@nexus/pipeline-signal` (minor), `@nexus/ui` (patch), `@nexus/worker` (patch)

### signal-once — minor/patch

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

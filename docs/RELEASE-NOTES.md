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

**1 changeset(s) pending**, affecting 2 package(s): `@nexus/pipeline-signal` (minor), `@nexus/worker` (patch)

### signal-once — minor/patch

An ingested event now becomes exactly one signal, and that signal keeps the event's owner.

- The queue job and the fallback poller both claim the event and insert its signal in a single statement, so a retry, a race between them, or several workers no longer produce duplicates. It stays atomic on Neon's HTTP driver, which has no transactions.
- Signals created by the poller used to have no owner, which hid them from the account that sent the event. They now carry `ownerId`.
- `ISignalSink.create` may return `null` when another consumer already promoted the event; `SignalProcessor` skips it without publishing.

<!-- release-notes:end -->

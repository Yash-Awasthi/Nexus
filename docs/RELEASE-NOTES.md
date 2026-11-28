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

**2 changeset(s) pending**, affecting 3 package(s): `@nexus/api` (minor), `@nexus/desktop` (minor), `@nexus/lsp` (minor)

### desktop-updater — minor

Ship the desktop installer, signed update feed and rollback, and make the LSP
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

### publish-lsp — minor

Publish the LSP client as its own package.

`@nexus/agent-core` is published and imports `@nexus/lsp` at runtime, so the
client cannot stay private: a published package that depends on an unpublished
one cannot be installed. The package now ships `dist/` under the same
`publishConfig` contract as the other packages, and reports per-language
availability from `PATH`.
<!-- release-notes:end -->

# @nexus/desktop

## 0.2.1

### Patch Changes

- b2b7500: The hosted site and the desktop app now do what they offer without Docker.

  - JavaScript and Python skills run in the permission-locked sandbox when there is no container; they always failed there before. Other languages are still refused rather than run on the host.
  - With Docker and `NEXUS_SANDBOX_IMAGE`, the server runs Go, Rust, Ruby, TypeScript and Bash itself, and the desktop app passes the setting on.
  - The sandbox page disables languages this server cannot run.
  - `/status` no longer reports "degraded" where nothing uses Docker.
  - Browser automation says there is no browser when there is none, instead of failing mid-run.
  - A request without a body gets a 400 from the field checks instead of a 500.
  - Go programs finish in the sandbox: the image carries a compiled standard library, which used to be rebuilt every run until the time limit.

## 0.2.0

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

## 0.1.0

First installable release. Windows gets a per-user NSIS installer; macOS gets a
hardened-runtime dmg. The app runs its own API against an embedded database, so
it works with no server and no network.

### Install and update

- `apps/desktop/electron-builder.yml` builds the NSIS installer and the dmg. The
  staged API's production `node_modules` ship beside the bundle; without them the
  packaged app cannot start (`@electric-sql/pglite` is loaded from disk).
- Updates read `manifest.json` and a detached Ed25519 `manifest.json.sig`. An
  unsigned manifest, a non-Ed25519 key, a non-https feed (loopback excepted), an
  oversized body, a sha256 mismatch, or a path outside the update directory are
  refusals. The downloaded installer is re-hashed immediately before it runs on
  quit.
- A new build that never reaches `/health/ready` is replaced once by the last
  confirmed installer and the app relaunches. The check starts after the window
  is shown: a feed that accepts and never answers added 0 ms to launch.
- The feed URL and public key are baked into `dist/update-config.json` at package
  time, because a shortcut launch has no environment. Environment variables still
  override the file for development.
- The NSIS uninstaller keeps the app data directory. A silent install, two
  launches and an uninstall were exercised on Windows; the installer is 314 MiB
  and the unpacked tree 1.4 GB.

### Local runtime

- The embedded API serves the built UI on a loopback port and authenticates the
  renderer with a per-profile key that is stored mode 600.
- The window, the API and the database share one data directory, and the window
  position plus the sealed session survive a restart.
- LSP is enabled for the desktop profile. Server availability is resolved from
  `PATH` per language, and a missing binary names the variable to set instead of
  failing the other tools.

### Known limits

- Signed installers and notarisation need the release secrets; a local build is
  unsigned. A policy-free live `/health/ready` rollback has not been produced
  from a published feed.
- There is no updater on Linux yet; the AppImage target exists but is not built
  by the release workflow.

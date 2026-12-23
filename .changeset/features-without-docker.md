---
"@nexus/api": patch
"@nexus/sandbox": patch
"@nexus/stealth-browser": patch
"@nexus/desktop": patch
"@nexus/ui": patch
---

The hosted site and the desktop app now do what they offer without Docker.

- JavaScript and Python skills run in the permission-locked sandbox when there is no container; they always failed there before. Other languages are still refused rather than run on the host.
- With Docker and `NEXUS_SANDBOX_IMAGE`, the server runs Go, Rust, Ruby, TypeScript and Bash itself, and the desktop app passes the setting on.
- The sandbox page disables languages this server cannot run.
- `/status` no longer reports "degraded" where nothing uses Docker.
- Browser automation says there is no browser when there is none, instead of failing mid-run.
- A request without a body gets a 400 from the field checks instead of a 500.
- Go programs finish in the sandbox: the image carries a compiled standard library, which used to be rebuilt every run until the time limit.

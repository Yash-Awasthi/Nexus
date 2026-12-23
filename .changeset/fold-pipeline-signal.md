---
"@nexus/worker": minor
---

Remove `@nexus/pipeline-signal`; its code and tests now live in `apps/worker/src/lib/pipeline-signal`, unchanged. The worker was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

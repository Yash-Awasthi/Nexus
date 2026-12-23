---
"@nexus/api": minor
---

Remove `@nexus/mail-ingest`; its code and tests now live in `apps/api/src/lib/mail-ingest`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

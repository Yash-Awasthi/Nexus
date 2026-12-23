---
"@nexus/api": minor
---

Remove `@nexus/feature-flags`; its code and tests now live in `apps/api/src/lib/feature-flags`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

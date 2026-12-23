---
"@nexus/api": minor
---

Remove `@nexus/researcher`; its code and tests now live in `apps/api/src/lib/researcher`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

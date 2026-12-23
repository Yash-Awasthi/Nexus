---
"@nexus/api": minor
---

Remove `@nexus/llm-tracer`; its code and tests now live in `apps/api/src/lib/llm-tracer`, unchanged. The API was its only consumer. Breaking for anyone importing the package directly: published versions stay installable, and no later one will ship.

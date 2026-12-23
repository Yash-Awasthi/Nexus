---
"@nexus/api": patch
---

A JSON `null` body, a NUL character in an id or query, and graph sync rows without an id answer 400 instead of 500.

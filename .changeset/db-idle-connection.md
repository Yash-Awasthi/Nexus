---
"@nexus/db": patch
"@nexus/worker": patch
---

A Postgres restart no longer ends the API or worker: the shared pool and the browser-task pool now handle the loss of an idle connection.

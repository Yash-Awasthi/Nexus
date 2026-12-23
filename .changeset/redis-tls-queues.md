---
"@nexus/agent-core": patch
"@nexus/api": patch
"@nexus/worker": patch
---

Job queues honour `rediss://` and the username in `REDIS_URL`. They connected without TLS before, so a managed Redis could not run queued work.

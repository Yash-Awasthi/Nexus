---
"@nexus/api": minor
---

Several API replicas can share one Postgres. Each store write is announced with `NOTIFY` so the others re-read the row, and one replica, holding an advisory lock, fires schedules, runs org agents, delivers webhooks and exports the audit log. Behind a transaction pooler set `DATABASE_URL_DIRECT`; see runbook §5.1.

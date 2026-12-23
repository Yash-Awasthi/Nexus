---
"@nexus/api": patch
---

Audit entries are no longer lost, and nested fields are tamper-evident.

- Concurrent events took the same sequence number and all but one were dropped (32 of 40 in a test on Postgres). Appends are now serialized by an advisory lock, with a retry where the driver has no transactions.
- Events about something named by a word rather than a uuid, and events containing a NUL character, were always dropped.
- The payload hash skipped nested fields. New entries hash all of them; `/audit/verify` still accepts entries written before.
- A refused budget change is no longer recorded as if it had happened.

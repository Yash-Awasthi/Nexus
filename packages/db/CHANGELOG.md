# @nexus/db

## 0.1.1

### Patch Changes

- 0217984: A Postgres restart no longer ends the API or worker: the shared pool and the browser-task pool now handle the loss of an idle connection.
- 5964404: A name clash on an MCP server answers 409 `name_taken` instead of a 500, and so does a workspace slug lost to a race.

  - Drizzle wraps the database error, so the old message match never fired; `isUniqueViolation` follows the `cause` chain to SQLSTATE 23505. Renaming an MCP server onto another of yours is covered too.
  - The schema now declares four indexes as partial, as the migrations built them (`workspaces_slug_udx`, both idempotency keys, `memory_entries_user_id_idx`), so drizzle-kit no longer sees drift. A test now fails on any table, column, nullability or index that differs between the two.
  - The cross-account test also checks that another account's list never shows your item, and that every nested route under an item refuses another account.

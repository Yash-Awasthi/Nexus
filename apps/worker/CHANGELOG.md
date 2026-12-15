# @nexus/worker

## 0.0.1

### Patch Changes

- e42be1b: An ingested event now becomes exactly one signal, and that signal keeps the event's owner.

  - The queue job and the fallback poller both claim the event and insert its signal in a single statement, so a retry, a race between them, or several workers no longer produce duplicates. It stays atomic on Neon's HTTP driver, which has no transactions.
  - Signals created by the poller used to have no owner, which hid them from the account that sent the event. They now carry `ownerId`.
  - `ISignalSink.create` may return `null` when another consumer already promoted the event; `SignalProcessor` skips it without publishing.

- Updated dependencies [67634df]
- Updated dependencies [e42be1b]
- Updated dependencies [5964404]
  - @nexus/agent-core@0.1.2
  - @nexus/pipeline-signal@0.2.0
  - @nexus/db@0.1.1
  - @nexus/browser-automation@0.1.2

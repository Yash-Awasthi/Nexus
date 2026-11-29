# @nexus/lsp

## 0.2.0

### Minor Changes

- 481f552: Publish the LSP client as its own package.

  `@nexus/agent-core` is published and imports `@nexus/lsp` at runtime, so the
  client cannot stay private: a published package that depends on an unpublished
  one cannot be installed. The package now ships `dist/` under the same
  `publishConfig` contract as the other packages, and reports per-language
  availability from `PATH`.

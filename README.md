<!-- SPDX-License-Identifier: Apache-2.0 -->

<div align="center">

<img src=".github/assets/nexus-logo.svg" alt="Nexus" width="96" />

# Nexus

Run, coordinate, and compare large language models from one place.

<p>
  <a href="https://github.com/Yash-Awasthi/Nexus/actions/workflows/test.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/Yash-Awasthi/Nexus/test.yml?branch=master&label=CI&logo=github&style=flat-square" alt="CI">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Apache--2.0-blue?style=flat-square" alt="License">
  </a>
  <img src="https://img.shields.io/badge/TypeScript-6.0-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Node-24+-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node">
  <img src="https://img.shields.io/badge/pnpm-12+-f69220?style=flat-square&logo=pnpm&logoColor=white" alt="pnpm">
</p>

<p>
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="#features"><strong>Features</strong></a> ·
  <a href="docs/ARCHITECTURE.md"><strong>Architecture</strong></a> ·
  <a href="docs/"><strong>Docs</strong></a> ·
  <a href="https://github.com/Yash-Awasthi/Nexus/issues"><strong>Issues</strong></a>
</p>

</div>

---

## 📸 Screenshots

<a href="docs/screenshots/after-login.jpg"><img src="docs/screenshots/after-login.jpg" width="100%" alt="Nexus workspace after login with setup steps, companies and spend"></a>

<a href="docs/screenshots/chat.jpg"><img src="docs/screenshots/chat.jpg" width="100%" alt="Nexus chat answering a question across several models with citations"></a>

<a href="docs/screenshots/grid.jpg"><img src="docs/screenshots/grid.jpg" width="100%" alt="Nexus pages: archetypes, connectors, marketplace, playground, discussion, research, sandbox, drive, costs, profile, tokens and keys"></a>

---

## What it is

Nexus sends the same task to several language models, coordinates multi-step agents,
and keeps memory across sessions — behind a Fastify API, a React dashboard, and
background workers. It is bring-your-own-key: you provide your LLM provider keys and
they stay within your deployment.

It is a TypeScript monorepo (pnpm + Turbo): apps for the API, dashboard, worker,
CLI, desktop shell and browser extension, plus 50 focused `@nexus/*` packages for
the runtime, council, memory, retrieval, drivers, and the rest. This page is a
starting point — the [docs](docs/) and the source go further.

Auth is hardened by default: HS256 or RS256 JWTs (`NEXUS_JWT_ALG`), exponential-backoff
login throttling, per-session / per-user token revocation, and self-service GDPR
erasure (`DELETE /api/v1/users/:id/data`) — see [docs/FEATURES.md](docs/FEATURES.md).

---

## Quick Start

You need **Docker**. For the hot-reload dev setup you also need **Node 24+** and **pnpm 12+**.

### Option A — Docker

```bash
git clone https://github.com/Yash-Awasthi/Nexus.git
cd Nexus

cp .env.example .env
# Set NEXUS_API_KEY and at least one LLM key (e.g. GROQ_API_KEY).
# DATABASE_URL and REDIS_URL are pre-filled for the local stack.

docker compose up
```

| Service | URL                   |
| ------- | --------------------- |
| API     | http://localhost:3000 |
| UI      | http://localhost:4173 |

```bash
curl http://localhost:3000/health   # verify
```

### Option C — 15 minutes, no Docker (first chat)

For a machine with Node 24+ and pnpm 12+: no Docker, no Postgres server, no Redis, no
model download. Everything below is copy-paste, and every step says how you know it
worked.

```bash
git clone https://github.com/Yash-Awasthi/Nexus.git
cd Nexus

pnpm install                             # 1. one workspace install
cp .env.example .env                     # 2. then set NEXUS_API_KEY to any dev value
pnpm --filter @nexus/cli exec nexus doctor   # 3. one line per dependency, each with its fix
pnpm dev                                 # 4. API :3000, UI :5173
curl -s localhost:3000/health            # 5. {"status":"ok"} — the API is up
```

Open <http://localhost:5173>, sign up with the e-mail of your choice (dev mode sends the
verification link to the console), and you have threads, missions, notifications, the
knowledge base and the CLI. **Chat needs a model**: either a driver key in `.env`
(`GROQ_API_KEY`, `OPENAI_API_KEY`, …) or a local model through Ollama
(`ollama pull qwen2.5:7b`), which `nexus doctor` will tell you is missing until you do.

What this path deliberately skips — and what each loss costs — is in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#offline-machine-no-docker-no-ollama-no-server-database).
The embedded database and the in-process KV are the reason it works.

**Measured, not estimated** — clean clone, Windows, Node 26, warm pnpm store, no Docker and no
Ollama, every step dying as written:

| Step                           | Wall time                                 |
| ------------------------------ | ----------------------------------------- |
| `git clone`                    | 2 s (local) / 8 s (GitHub)                |
| `pnpm install`                 | 49 s (from the store) / 82 s (cold store) |
| `nexus doctor`                 | 2 s, exit 0                               |
| `pnpm dev` → `/health` answers | 23 s                                      |
| **Steps 1–5 together**         | **~1.5 minutes**                          |

That leaves about thirteen of the fifteen minutes for the step that needs a choice and a
download: `ollama pull qwen2.5:7b` (~4.7 GB) or a driver key. The two numbers this table cannot
promise are the model download — a network measurement, not ours — and the browser sign-up, which
is a human clicking a link the dev server prints.

### Option B — Local dev (hot reload)

```bash
git clone https://github.com/Yash-Awasthi/Nexus.git
cd Nexus

pnpm install
docker compose up -d postgres redis     # just the infra

cp .env.example .env                     # set NEXUS_API_KEY + one LLM key
pnpm db:migrate
pnpm dev                                 # API :3000 · UI :5173 · worker
```

Run a single service with `pnpm dev:api` or `pnpm dev:ui`.

Setup not going to plan? See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

### Runtime data layer

Two state backends, both optional in dev:

- **PostgreSQL** (`DATABASE_URL`) — relational data, vector memory, migrations via `pnpm db:migrate`.
- **Redis** (`REDIS_URL`) — BullMQ queues and the **shared KV** that makes research jobs, threads, notifications, and the usage/cost log durable across API restarts and pods.

If no Redis/Upstash is configured, the shared KV falls back to an in-process
memory store — fine for a quick dev spin-up, but **not** durable: data does not
survive an API restart and is not shared across pods. Production needs Redis
(or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`). See
[docs/OPS.md](docs/OPS.md) for the store TTLs, recovery semantics, and health
observability.

---

## Features

### Model intelligence

- **Council deliberation** — send one question to several models in parallel, then blind review, debate, and synthesize a verdict; run A/B model arenas for head-to-head comparison on the same prompts.
- **Multi-provider routing** — OpenAI, Anthropic, Groq, Gemini, Mistral, DeepSeek, Ollama, and more, with health-aware failover, live per-model capability discovery, and tiered response caching (LRU + shared KV, deterministic prompts only — cache hits cost $0 in the usage stats).
- **Bring your own keys** — per-user provider keys on the Provider Keys page, AES-256-GCM encrypted at rest and used server-side only.
- **Cost transparency** — per-model, per-user spend tracking with honest usage accounting.

### Agents & missions

- **Long-horizon missions** — plan → act → review → improve loops with skill execution, deterministic harness pre-execution, and a reviewer that rejects empty or dishonest work.
- **Structured dispatch contract** — every mission worker runs against OBJECTIVE / OUTPUT / TOOLS / BOUNDARIES, folded into the system prompt so the agent acts autonomously within concrete constraints.
- **Escalation-breaker guardrails** — a steer → constrain → stop ladder fed by loop, error-storm, token-velocity, and cost-cap detection; one level per tick, automatic recovery, `hardStop` opt-in, all tunable via `MISSION_BREAKER_*` env vars.
- **Agent-CLI terminal plane** (local installs) — spawn real PTY sessions for Codex, Claude Code, VS Code, OpenCode, and other installed CLIs; stream output over SSE, type into and resize sessions, kill on demand. Hard-gated to loopback so a hosted deployment never exposes process spawning.
- **Sandboxed code execution** — the page's JavaScript and Python run locally under Node's permission model; with Docker, skills and every other language run in an image with `--network none`, a read-only rootfs, a memory cap and a non-root user. Without it, JavaScript and Python skills use the permission-locked process and everything else is refused, never run on the host.

### Memory & knowledge

- **Vector + graph retrieval** — store and recall information across sessions; every research run and deliberation is captured as a zero-write-cost session graph.
- **Durable shared state** — research jobs, threads, notifications, and the usage log survive API restarts and span pods via the Redis-backed shared KV.

### Platform

- **Fastify API + React dashboard + BullMQ workers** in one pnpm/Turbo monorepo, with a versioned `/api/v1` surface and OpenAPI spec.
- **Hardened auth** — HS256/RS256 JWTs (alg-pinned), exponential-backoff login throttling, per-session token revocation, and self-service GDPR erasure.
- **Auditable & observable** — HMAC-SHA256-chained audit log, OpenTelemetry traces, health endpoints, Prometheus-ready metrics.
- **Deploy anywhere Node runs** — Docker Compose for the full stack, or the `render.yaml` blueprint for a single web service. The API and UI also run as plain Node processes.
- **Tested** — hermetic unit suites, e2e assertions against the real HTTP surface, and CI (lint + typecheck + tests) on every push.

## Deployment modes

Nexus runs in two modes that differ in what is reachable. The difference is
enforced by the code, not by convention:

| Capability                                                            | Desktop app                                                      | Hosted site (Render blueprint)                       |
| --------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------- |
| Chat, council, discussions, missions, companies, workflows, knowledge | ✅                                                               | ✅                                                   |
| Accounts and sign-in                                                  | ✅ on this machine                                               | ✅ plus GitHub and Google when configured            |
| Web search                                                            | ✅ DuckDuckGo and Wikipedia, or your search key                  | ✅ the same                                          |
| JavaScript and Python: sandbox page and skills                        | ✅                                                               | ✅                                                   |
| Go, Rust, Ruby, TypeScript, Bash in the sandbox                       | ⚠️ with Docker and `NEXUS_SANDBOX_IMAGE`                         | ⚠️ through the local sandbox helper on your machine  |
| Shell commands in missions                                            | ⚠️ with Docker and `NEXUS_SANDBOX_IMAGE`                         | 🚫 no Docker on the host                             |
| Commands run by coding and company agents                             | ✅ on your machine, behind the approval policy                   | 🚫 refused: no Docker on the host                    |
| Terminals (Codex, Claude Code, …) and local MCP servers               | ✅                                                               | 🚫 never started on a shared server                  |
| Local models (Ollama)                                                 | ✅                                                               | ⚠️ only if the server hosts Ollama                   |
| Browser automation                                                    | ⚠️ after `npx patchright install chromium`, or `BROWSER_CDP_URL` | ⚠️ only with `BROWSER_CDP_URL`                       |
| Files in drives and agent workspaces                                  | ✅ kept on disk                                                  | ⚠️ lost on restart unless `DRIVE_BACKUP_S3_*` is set |
| Account email (verify, reset)                                         | not needed                                                       | needs `RESEND_API_KEY`                               |

A server with its own Docker and `NEXUS_SANDBOX_IMAGE` runs the refused rows too, inside containers.

**The local terminal plane** — the "office of agents" surface — spawns a
real PTY session for an installed CLI (`POST /api/local/pty`), streams its
output over SSE (`GET /api/local/pty/:id/stream`), and drives it with
`write` / `resize` / `DELETE`. It spawns processes on the machine the API runs
on, so it is hard-gated to loopback addresses (`127.*`, `::1`, `::ffff:127.*`)
— a non-loopback caller always gets `403 local_only`, and only explicit
`NEXUS_LOCAL_PTY_FORCE=1` (tests / remote debugging) opens it up outside production; a deployed server ignores it and stays loopback-only.

`GET /api/local/status` reports the live deployment surface — whether this
request is loopback, whether the PTY plane is reachable, which agent CLIs are
installed, and whether the configured Ollama URL answers. On the hosted site
this route itself is the 403 — which _is_ the answer.

**Mission guardrails** are configured via `MISSION_BREAKER_*` env vars
(`MISSION_BREAKER_ENABLED`, `_HARD_STOP`, `_REPEATED_TOOL_LIMIT`,
`_ERROR_STORM_LIMIT`, `_TOKEN_VELOCITY_PER_MIN`, `_COST_CAP_USD`,
`_COST_CAP_TOKENS`). The breaker is on by default, caps at `constrained`
unless `MISSION_BREAKER_HARD_STOP=true`, and annotates any steered/stopped
mission record with its level and reason.

Auth is hardened by default: HS256 or RS256 JWTs (alg-pinned, one shared issuance path for password + OAuth/OIDC/SAML), exponential-backoff login throttling, per-session token revocation, and self-service GDPR erasure.

The capability reference and SDK snippets are in [docs/FEATURES.md](docs/FEATURES.md).

---

## Quality bar

- **Unit tests** across every package (`pnpm test`); the current count is in [docs/STATUS.md](docs/STATUS.md). Suites are hermetic: no live services.
- **47 UI e2e tests** at phone width against the real HTTP surface (11 skipped on this machine), plus a desktop spec that signs up, chats, runs a skill and survives a restart. Separate suites cover auth (token rotation, lockout, revocation, erasure), rate limiting (a 100-request stampede counted exactly), and restart-survival of the user-facing stores.
- CI runs lint, typecheck, and tests on every push; the audit log is HMAC-SHA256 chained.

---

## Documentation

| Doc                                                | What's in it                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| [docs/FEATURES.md](docs/FEATURES.md)               | Capability reference, core concepts, SDK usage                            |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)       | System diagram, repository layout, toolchain, ADRs                        |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)           | Environment variables, Docker, hosting, observability                     |
| [docs/TESTING.md](docs/TESTING.md)                 | Unit, e2e, accessibility, and load testing                                |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common setup and dev-server fixes                                         |
| [docs/runbook.md](docs/runbook.md)                 | Operations: scaling, incidents, backup/restore                            |
| [docs/OPS.md](docs/OPS.md)                         | Health payloads, SSE streams, durable stores, shutdown                    |
| [docs/STATUS.md](docs/STATUS.md)                   | Live build status — what works, architecture invariants                   |
| [docs/DESIGN-TOKENS.md](docs/DESIGN-TOKENS.md)     | The one place UI colour and size come from, and the gate that enforces it |
| [CONTRIBUTING.md](CONTRIBUTING.md)                 | Code standards, branch strategy, PR template                              |
| [SUPPORT.md](SUPPORT.md)                           | Where to ask, what a good report has, what is not supported               |

---

## Common commands

```bash
pnpm dev          # All services in watch mode (or dev:api / dev:ui)
pnpm build        # Build everything
pnpm test         # Vitest suite (pnpm --filter <pkg> test for one package)
pnpm typecheck    # tsc --noEmit across all packages
pnpm lint         # ESLint + Prettier
pnpm db:migrate   # Apply Drizzle migrations
```

---

## Contributing & security

Contributions are welcome — bug fixes, new LLM driver adapters, feed sources, or docs.
Fork, branch, make your changes with tests, run `pnpm typecheck && pnpm test && pnpm lint`,
and open a PR. See [CONTRIBUTING.md](CONTRIBUTING.md).

Code execution runs in a sandbox (`--network none`, read-only filesystem, memory cap).
Audit log entries are HMAC-SHA256 chained, and secrets are read from the environment.
Report vulnerabilities privately via GitHub Security Advisories; see [SECURITY.md](SECURITY.md).
For where a question or a bug report goes, and what support can promise, see [SUPPORT.md](SUPPORT.md).

---

## License

[Apache 2.0](LICENSE).

<div align="center">
  <sub>Built by <a href="https://github.com/Yash-Awasthi">Yash Awasthi</a></sub>
</div>

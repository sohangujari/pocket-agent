# Pocket Agent — Product Requirements

**Version:** 0.2.2 · **Date:** 14 Dec 2026 · **Owner:** Sohan
**Status:** Phase 0 done locally (CI, env guard, ScriptedProvider); nothing live yet.
**Companion:** [PLAN.md](PLAN.md) has the phase-by-phase build plan, exit tests and testing strategy.

**Changes since 0.2.1:** tool count corrected to 26; table count corrected to 20; §7.4 is now a table for each tool, showing each tool's target risk class, its current setting in code, and whether it's idempotent; the six demo use cases are named; metrics have numeric targets; there's a new §7.9 (auth on every route) and §9 has new rows for cold start, prompt injection and provider exhaustion; the code gaps found in review are listed in §12.

## 1. Vision

A single-owner autonomous agent that lives on a server and is controlled from anything: a ₹8k phone, a browser, a terminal, Telegram or Discord. The device is only a remote control. Reasoning, tools, memory and scheduling all run server-side, so work continues with every device off.

## 2. Problem

Personal AI assistants are either chat-only (no real actions), desktop-bound (useless from a phone, dead when the lid closes), or platform agents you can't audit. There is no cheap, self-hosted agent that does multi-step work with tools, remembers across sessions, learns reusable skills, and keeps running while you're away.

## 3. Users & jobs

One technical owner (Sohan), who uses a low-end Android phone most of the day. These six jobs are also the **demo use cases** behind the success metrics in §10:

| # | Demo use case | Exercises |
| --- | --- | --- |
| D1 | "Research these competitors and save me a table" while commuting | web tools, artifacts, multi-step loop |
| D2 | "Every weekday at 9, send me the news digest on Telegram" | recurring schedule, channel delivery |
| D3 | "Remember I deploy on Render with pnpm", recalled in a new session next month | memory approval, cross-session recall |
| D4 | A skill proposed from a successful run is approved and reused on a similar task | skill proposal, `skill_view`, usage tracking |
| D5 | A wrong memory is corrected, then rolled back to the earlier version | memory versions, diff, rollback |
| D6 | "Remind me today at 3 PM", then a risky action is approved from a Telegram button and the full trace is read later on web | one-time reminder, cross-channel approval, run replay |

## 4. Goals

| # | Goal | Measured by |
| --- | --- | --- |
| G1 | Does real work: multi-step tool loop, approvals, subagents, artifacts | D1, D6 |
| G2 | Auditable memory: core + history, versioned, every entry has a reason | D3, D5 |
| G3 | Self-improving skills: proposed from runs, approved, versioned, usage-tracked | D4 |
| G4 | Durable on cheap infra: Render + Supabase; runs survive sleep/restart/closed tabs | resume metric (§10) |
| G5 | Low-end first: ≤150 KB JS (≤80 KB Lite), usable at 360 px on 2 GB RAM | bundle check in CI |
| G6 | Safe by default: dangerous tools off, side effects need approval, keys never reach the client | §7.4 table enforced by test |
| G7 | Deploy in under 10 minutes from a fresh clone | timed fresh-clone deploy (§14) |

## 5. Non-goals for v1

Desktop app, voice, native mobile apps, multi-tenancy/teams/billing, local inference, self-hosted Chromium, channels beyond Telegram + Discord. Slack, WhatsApp and webhooks are v1.1.

## 6. Scope — v1

**Client:** responsive web dashboard (PWA, Lite mode), CLI over HTTP, OpenAI-compatible `/api/v1/chat/completions`, Telegram bot, Discord slash commands.

**Core:** chat sessions, DB-backed runs with SSE streaming and replay, cancellation, step/token/USD budgets, provider fallback, approvals, memory, skills, schedules, artifacts, session search, subagents.

**Ops:** Docker Compose for local, Render `render.yaml`, Supabase Postgres + Storage, health check, cron tick.

## 7. Functional requirements

### 7.1 Auth & ownership

- Single owner; no email collected anywhere.
- First visit sets a dashboard password (scrypt hash, HS256 cookie, 30-day expiry). Agent/owner names live in Settings → Profile.
- Setup requires `SETUP_TOKEN`, and claiming the owner is **one atomic write** (for example, an insert that does nothing if an owner already exists). A "does an owner exist?" check followed by a separate write is not enough: two simultaneous requests can both pass the check. Once an owner exists, setup is permanently unavailable.
- API keys are encrypted with AES-256-GCM using `MASTER_KEY`. The ciphertext format carries a version byte so the key can be rotated later.

### 7.2 Chat & runs

- Send a prompt → run queue → worker executes → SSE streams text, tool calls, results, todos, approvals, usage.
- States: `queued → running ⇄ awaiting_approval / awaiting_clarify → completed | failed | cancelled | budget_exceeded | interrupted`.
- Workers claim runs with `FOR UPDATE SKIP LOCKED` and a renewable lease. A run whose lease expires is reclaimed.
- **Resume:** every tool call is recorded (`started` / `finished`) before and after it runs. On reclaim, finished calls are replayed from the record. A call left `started` is re-run only if its tool is idempotent (§7.4). Otherwise the run emits `tool_outcome_unknown` and asks the owner.
- Reconnect replays events by `after=seq`. Lite mode falls back to polling.

### 7.3 Tools (26)

| Group | Tools |
| --- | --- |
| Web (4) | `web_search`, `web_fetch`, `http_request`, `vision_analyze` |
| Files (4) | `file_read`, `file_write`, `file_list`, `artifact_save` |
| Memory (6) | `memory_add`, `memory_list`, `memory_search`, `memory_update`, `memory_remove`, `memory_propose` |
| Skills (4) | `skill_create`, `skill_list`, `skill_view`, `skill_update` |
| Automation (4) | `schedule_create`, `schedule_list`, `schedule_delete`, `todo_write` |
| Sessions (1) | `session_search` |
| System (1) | `terminal` (off by default) |
| Agent (2) | `delegate_task`, `clarify` |

### 7.4 Risk policy (by side effect)

| Class | Default |
| --- | --- |
| Read-only | auto |
| Internal write (files, artifacts, todos) | auto + audit log |
| Persistent self-change (memory writes, skills, schedules) | approval (auto-approve is opt-in per class) |
| Outbound side effect (non-GET HTTP, channel sends) | approval |
| Code execution | approval + sandbox only |

Each tool's class is below. A unit test asserts that every registered tool appears in this table with the same class, so the spec and code can't drift apart again. The "Code today" column shows the `risk` value in code on 14 Dec 2026. Rows marked ⚠ don't match the target yet.

| Tool | Target class | Code today | Idempotent |
| --- | --- | --- | --- |
| `web_search`, `web_fetch`, `vision_analyze` | Read-only | safe | yes |
| `file_read`, `file_list` | Read-only | safe | yes |
| `memory_list`, `memory_search` | Read-only | safe | yes |
| `skill_list`, `skill_view`, `schedule_list`, `session_search` | Read-only | safe | yes |
| `clarify` | Read-only | safe | yes |
| `file_write` | Internal write | safe | yes (same path, same content) |
| `artifact_save` | Internal write | safe (no audit) ⚠ | no |
| `todo_write` | Internal write | safe (no audit) ⚠ | yes (replaces list) |
| `memory_propose` | Internal write (creates a proposal only) | safe | no |
| `memory_add` | Persistent self-change | caution | no |
| `memory_update`, `memory_remove` | Persistent self-change | caution | yes |
| `skill_create`, `skill_update` | Persistent self-change | caution | no |
| `schedule_create` | Persistent self-change | caution | no |
| `schedule_delete` | Persistent self-change | caution | yes |
| `http_request` | Read-only for GET; outbound for other methods | safe for GET, caution otherwise (`riskOf`) | GET only |
| `delegate_task` | Same as the riskiest tool the subagent is given (child runs pass through the same approval gate) | safe | no |
| `terminal` | Code execution | dangerous | no |

Mapping to code: read-only and internal write → `safe`; persistent self-change and outbound → `caution`; code execution → `dangerous`. The default `APPROVAL_MODE=writes` asks for approval on `caution` and `dangerous`. A tool can set `riskOf(input)` when its risk depends on arguments (`http_request`). `packages/tools/test/safety.test.ts` enforces this table. Still open: audit-log entries for internal writes (⚠ rows).

### 7.5 Memory & skills

- Core memory has a size budget (2,200 chars). Going over it forces a consolidation proposal; nothing is silently dropped.
- History is searchable and versioned, with diffs and rollback. Every entry records its provenance (run, message, or tool output it came from).
- Post-run reflection uses the cheap model and only creates proposals. Nothing activates itself.
- Skills: the name/description index is injected, the body is loaded on demand, and usage is recorded. Skill bodies are scanned for injection before they can be activated.

### 7.6 Schedules & reminders

- One-time and recurring, in the owner's timezone (default `Asia/Kolkata`).
- "Remind me today at 1:28 PM" works. One-time reminders disable themselves after firing.
- **Exactly once:** due schedules are claimed with `FOR UPDATE SKIP LOCKED`, and the run is created in the same transaction that advances `next_run_at`. A fire key (`schedule_id + scheduled_for`) is unique in the database, so an overlapping cron tick and worker loop can't fire twice.
- Missed fires: catch up once if less than 1 hour late, otherwise log the fire as missed.
- An in-chat toast confirms a created reminder and stays until dismissed.

### 7.7 Channels

- Telegram webhook (messages, `/ask`, `/new`, approval buttons) and Discord HTTP interactions (ed25519 signature check, deferred response + follow-up). Credentials are encrypted.
- Allowlists deny by default. One approval decision wins across web/Telegram/Discord (first write wins, enforced in the database). Results push back to the originating channel.
- Long answers are chunked to each channel's message limit.

### 7.8 Models

- Providers: OpenAI, Anthropic, Gemini, Z.ai, OpenRouter, NVIDIA NIM, custom OpenAI-compatible.
- Per-role models (main/fast/summary/vision/review/embedding) with fallback chains.
- Configured in the UI; saving a key activates the provider. Model IDs are never pinned in this document.
- If every provider in a chain fails, the run ends `failed` with each provider's error in the trace. It does not retry forever.

### 7.9 API surface

Every HTTP route is either authenticated (owner cookie or CLI token), signature-checked (Telegram secret, Discord ed25519, `CRON_SECRET`), or on a short public allowlist (`/api/health`, login, setup). A test enumerates `app/api/**/route.ts` and fails if a route is in none of these groups.

## 8. Architecture

- npm-workspace TypeScript monorepo: `apps/web` (Next.js 15, React 19, Tailwind 4), `apps/cli`, `packages/{shared,db,core,tools}`.
- Supabase Postgres via Drizzle, with about 20 tables. `packages/db/src/schema.ts` is the source of truth; this document doesn't list them.
- The worker runs in-process. A pg_cron heartbeat wakes a sleeping free-tier Render instance.
- One OpenAI-compatible client for all providers; no SDK lock-in.

## 9. Non-functional

| Area | Target |
| --- | --- |
| Perf | ≤150 KB initial JS, ≤80 KB Lite; Lighthouse ≥90; FCP ≤1.8 s |
| Cold start | Queued → first streamed token ≤20 s on a sleeping free instance; ≤3 s when warm |
| Devices | 360 px, 2 GB RAM, ARMv7 Android; iOS PWA via replay |
| Reliability | ≥95% resume success on killed runs; SSE heartbeat through proxies |
| SSRF | Resolve DNS and block private, loopback, link-local, CGNAT (`100.64/10`) and IPv4-mapped IPv6 addresses by **IP**, not by hostname pattern. Follow redirects manually and re-check every hop. Applies to `web_fetch`, `http_request`, `vision_analyze`. |
| Path traversal | File tools resolve paths and reject anything outside the workspace root, including via symlinks |
| Prompt injection | Tool output (web pages, files, skill bodies) can never cause an outbound side effect or persistent self-change without approval. The §7.4 classes are what enforce this. |
| Secrets | Keys never sent to the client; no local exec in production |
| Cost | Per-run and per-day USD caps; reflection uses the cheap model |
| Storage | Token-delta batching; 30-day run-event compaction |

## 10. Success metrics

All are queryable from `runs`, `usage_ledger` and `skill_usage`. If it can't be queried, it isn't a metric.

| Metric | Target | How measured |
| --- | --- | --- |
| Demo task success | ≥80% across D1–D6 on live infra | each case run 5 times; pass = owner signs off the output |
| Resume success | ≥95% | 20 runs killed at random steps, then restarted; pass = correct final state, with no non-idempotent tool re-run |
| Cost per run | median ≤ $0.02, p95 ≤ $0.15 | `usage_ledger` over the 7-day dogfood |
| Daily spend | never over the daily cap | `usage_ledger` grouped by day |
| Skill reuse | ≥1 approved skill reused during dogfood | `skill_usage` |

## 11. Definition of done

**Built** (compiles, typechecks, unit tests) → **Verified locally** (integration + E2E on Docker Postgres with ScriptedProvider) → **Verified live** (deployed with real tokens, manual checklist signed). v1.0 ships when every v1 feature is Verified live.

## 12. Current status (14 Dec 2026)

| Phase | Status |
| --- | --- |
| 0 Safety net | ✅ done locally: CI (lint/typecheck/unit/build + integration), Zod env guard, ScriptedProvider, smoke run. Lint has 0 errors and 33 `any` warnings; 9 unit tests across 2 files. Not yet committed. |
| 1 Live foundation | 🟡 started. Done 14 Dec: `SETUP_TOKEN` (required in production) and atomic owner claim. Next: Render deploy, health with migration version, pg_cron |
| 2 Agent core | 🟡 built, unverified. Missing: per-tool-call record and idempotency-aware resume (stale runs are currently just set back to `queued`), USD budgets, batching, compaction, kill/resume tests |
| 3 Tools & safety | 🟡 built, unverified. Done 14 Dec: SSRF checks resolved IPs and re-checks every redirect hop; tool risks match §7.4; approval default is `writes`. Open: DNS-rebinding pin, path-traversal suite, audit for internal writes. |
| 4 Memory & skills | 🟡 built, unverified. Memory writes now need approval. |
| 5 Schedules | 🟡 built, unverified. Done 14 Dec: due rows claimed with `FOR UPDATE SKIP LOCKED` in one transaction with the run insert; fires over 1 h late are logged `schedule_missed`. Open: unique fire key, integration test. |
| 6 Channels | 🟡 built, unverified; no live tokens |
| 7 PWA/perf | 🟡 partial; no bundle/Lighthouse/device checks |
| 8 Hardening | ⬜ not started |
| 9–11 Hermes parity / beyond | ⬜ not started |

## 13. Top risks

1. **Owner bootstrap race.** Fixed in code (token + atomic claim); verify live in Phase 1.
2. **Discord's 3-second reply limit.** This conflicts with G4: free Render cold starts can't meet it. Decision needed in Phase 6: either prove the deferred response works from a cold start, or Discord requires the Render Starter plan.
3. **The in-process worker dies with the container.** Needs tested leases and idempotency-aware resume.
4. **Losing `MASTER_KEY` means losing every saved key.** Back it up offline; the ciphertext format is versioned.
5. **SSRF via DNS rebinding.** Redirects and resolved IPs are checked; the gap between resolving and connecting remains (see `ponytail:` note in `packages/tools/src/helpers.ts`).
6. **Free Supabase storage fills up from `run_events`.** Batch and compact.

## 14. Release criteria (v1.0)

- Every v1 feature Verified live; D1–D6 meet the §10 target.
- Setup token enforced and owner claim atomic; a second signup is impossible.
- `EXEC_BACKEND` is disabled or an isolated backend in production.
- SSRF (including redirect, DNS and IPv6 cases), path-traversal and injection suites green.
- The §7.4 tool-class test and the §7.9 route-auth test are green.
- Bundle budgets met in CI.
- Timed fresh-clone deploy under 10 minutes (G7).
- Backup + restore drill done; `MASTER_KEY` stored offline.
- 7-day dogfood with no critical bugs.

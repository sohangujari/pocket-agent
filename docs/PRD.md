# Pocket Agent — Product Requirements & Build Plan

**Version:** 0.3 · **Date:** 14 Dec 2026 · **Owner:** Sohan
**Status:** Phase 1 in progress. Installer, setup token, login rate limiting, health migration status and provider connection test are built and verified locally. Nothing deployed live yet.

This is the single source of truth for what Pocket Agent is, how it works, what it must do, and the order it gets built in. It replaces PRD v0.2.2 and `PLAN.md`.

| Version | Date | Change |
| --- | --- | --- |
| 0.1 | 9 Nov 2026 | First draft |
| 0.2 | 17 Nov 2026 | Matched the PRD to the code; added phases and Built → Verified definitions |
| 0.2.2 | 14 Dec 2026 | Tool risk table, demo use cases, measurable metrics |
| **0.3** | **14 Dec 2026** | **One document: how it works, every feature spec, security model, improvement backlog, phases 0–12, testing, risks, open decisions** |

---

## Contents

1. [Summary](#1-summary)
2. [Vision and principles](#2-vision-and-principles)
3. [Problem](#3-problem)
4. [Users, jobs and demo use cases](#4-users-jobs-and-demo-use-cases)
5. [Goals and non-goals](#5-goals-and-non-goals)
6. [How it works](#6-how-it-works)
7. [Feature specifications](#7-feature-specifications)
8. [Non-functional requirements](#8-non-functional-requirements)
9. [Security model](#9-security-model)
10. [Improvement backlog](#10-improvement-backlog)
11. [Phased roadmap](#11-phased-roadmap)
12. [Testing strategy](#12-testing-strategy)
13. [Success metrics](#13-success-metrics)
14. [Risks](#14-risks)
15. [Open decisions](#15-open-decisions)
16. [Release criteria for v1.0](#16-release-criteria-for-v10)
17. [Appendix](#17-appendix)

---

## 1. Summary

Pocket Agent is a self-hosted AI agent for one person. It runs on a server, not on your device. You talk to it from a cheap phone, a browser, a terminal, Telegram or Discord; it does multi-step work with real tools, asks before risky actions, remembers what matters, turns good work into reusable skills, and runs scheduled jobs while every device you own is switched off.

It installs with one command, runs on free infrastructure (Render + Supabase) or Docker, and keeps every action auditable.

## 2. Vision and principles

**Vision:** the device is only a remote control. Reasoning, tools, memory and scheduling all live on the server, so the agent keeps working when you close the tab, lose signal or turn off your phone.

**Principles** (used to settle trade-offs):

1. **Durable over clever.** Every run is a database row with a cursor. A crash, deploy or sleep must never lose work or repeat a side effect.
2. **Nothing silent.** Memory, skills and schedules change only with a visible reason and, by default, your approval. Every action has an audit trail.
3. **Low-end first.** If it doesn't work on a ₹8k Android phone on 3G, it isn't done.
4. **Safe by default.** Dangerous capabilities start off. Untrusted content (web pages, files, tool output) can never trigger side effects on its own.
5. **One owner, no accounts.** No email, no signup, no multi-tenancy. Simplicity is a feature.
6. **Cheap to run.** Free tiers must be enough for daily personal use; costs are capped and visible.
7. **Provider-neutral.** One OpenAI-compatible client; switching models is a setting, not a rewrite.

## 3. Problem

Personal AI assistants fall into three camps, and none fits a person who mostly uses a phone:

| Camp | Example shape | What's missing |
| --- | --- | --- |
| Chat-only | Hosted chat apps | Can't take real actions, forget across sessions, stop when you leave |
| Desktop-bound | Local agents and IDE tools | Useless from a phone; die when the laptop lid closes |
| Platform agents | Closed hosted agents | Can't be audited or self-hosted; your memory lives in someone else's product |

There is no cheap, self-hosted agent that does multi-step tool work, remembers across sessions, learns reusable skills, keeps running while you're away, and is fully usable from a low-end phone.

## 4. Users, jobs and demo use cases

**Primary user:** one technical owner, on a low-end Android phone most of the day, with occasional laptop access. Comfortable deploying a Docker app or a Render blueprint, not interested in babysitting it.

**Jobs to be done** and the demo use cases that prove them. These drive the success metrics in §13.

| # | Demo use case | Proves |
| --- | --- | --- |
| D1 | "Research these 5 competitors and save me a comparison table" from a phone on the way to work | Web tools, multi-step loop, artifacts, tables render on mobile |
| D2 | "Every weekday at 9, send me the AI news digest on Telegram" | Recurring schedules, channel delivery, runs while devices are off |
| D3 | "Remember I deploy on Render with pnpm", recalled correctly a month later in a new session | Memory approval, cross-session recall |
| D4 | A skill is proposed from a successful run, approved, and reused on a similar task | Skill learning loop, usage tracking |
| D5 | A wrong memory is corrected, then rolled back to the earlier version | Memory versions, diff, rollback, provenance |
| D6 | "Remind me at 3 PM" fires on time; a risky action is approved from a Telegram button; the full trace is read later on web | One-time reminders, cross-channel approvals, run replay |
| D7 | A run is killed mid-way (deploy or crash) and finishes correctly after restart, with no side effect repeated | Leases, idempotent resume |
| D8 | A fresh install on a new machine reaches a working first chat in under 10 minutes | Installer, onboarding |

## 5. Goals and non-goals

### Goals for v1.0

| # | Goal | Measured by |
| --- | --- | --- |
| G1 | Does real work: multi-step tool loop, approvals, subagents, artifacts | D1, D6 |
| G2 | Auditable memory: core + archive, versioned, every entry has provenance | D3, D5 |
| G3 | Self-improving skills: proposed, approved, versioned, usage-tracked | D4 |
| G4 | Durable on cheap infra: runs survive sleep, restart and closed tabs | D7, resume metric |
| G5 | Low-end first: ≤150 KB initial JS (≤80 KB Lite), usable at 360 px on 2 GB RAM | CI bundle check, device test |
| G6 | Safe by default: risky tools need approval, keys never reach the client | §9 test suites |
| G7 | Install in under 10 minutes from nothing | D8, timed |

### Non-goals for v1

Native mobile or desktop apps · voice · multi-user, teams or billing · local model inference · self-hosted browser (Chromium) · channels beyond Telegram and Discord (Slack, WhatsApp, email and webhooks are Phase 10) · a public skills marketplace.

---

## 6. How it works

### 6.1 System overview

```mermaid
flowchart LR
  subgraph Clients["Any device (remote controls)"]
    PWA["Web dashboard / PWA"]
    CLI["CLI (HTTP)"]
    TG["Telegram"]
    DC["Discord"]
    API["OpenAI-compatible API"]
  end

  subgraph Server["Server (Render or Docker)"]
    WEB["Next.js app<br/>pages + API routes"]
    WK["In-process worker<br/>claims runs, executes loop"]
    TOOLS["26 tools<br/>risk-classed"]
  end

  subgraph Data["Postgres (Supabase or Docker)"]
    DB[("runs · run_events · messages<br/>approvals · memories · skills<br/>schedules · usage · audit")]
  end

  LLM["Model providers<br/>OpenAI · Anthropic · Gemini · Z.ai<br/>OpenRouter · NVIDIA NIM · custom"]
  CRON["pg_cron heartbeat<br/>/api/cron/tick"]

  Clients --> WEB
  WEB <--> DB
  WK <--> DB
  WK --> LLM
  WK --> TOOLS
  CRON --> WEB
  WK -. "results, approvals" .-> TG & DC
```

Everything stateful lives in Postgres. The web process is stateless apart from the worker loop, which can die at any moment and be replaced.

### 6.2 The life of a task

1. **You send a prompt** from any client. The API writes a `messages` row and a `runs` row with status `queued`, then returns the run id immediately.
2. **A worker claims the run** with `SELECT … FOR UPDATE SKIP LOCKED` and takes a lease (heartbeat). Two workers can never run the same task.
3. **The loop runs** step by step: build context (system prompt, core memory, skill index, conversation) → call the model (with fallback chain) → for each tool call, check its risk class.
4. **Safe tools run immediately.** Risky tools pause the run (`awaiting_approval`) and send an approval request to web and to the channel the task came from. The first decision anywhere wins.
5. **Every event is persisted** to `run_events` with a sequence number: text deltas, tool calls, results, todos, approvals, usage. Clients stream them over SSE and reconnect with `after=seq`, so nothing is missed; Lite mode polls instead.
6. **Budgets are checked each step** (steps, tokens, USD per run, USD per day). Hitting one ends the run as `budget_exceeded`, not `failed`.
7. **When the run finishes,** the result is pushed back to the originating channel, and a cheap model reflects on the run. Reflection may only create **proposals** (memories, skills), never active changes.
8. **If the worker dies** mid-run, the lease expires and another worker reclaims the run, replays from the last checkpoint, and never repeats a non-idempotent tool call.

### 6.3 Run states

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: worker claims (lease)
  running --> awaiting_approval: risky tool
  awaiting_approval --> running: approved / rejected
  running --> awaiting_clarify: agent asks a question
  awaiting_clarify --> running: owner answers
  running --> completed
  running --> failed
  running --> budget_exceeded
  queued --> cancelled
  running --> cancelled
  awaiting_approval --> cancelled
  running --> queued: lease expired (worker died)
```

### 6.4 The learning loop

```mermaid
flowchart LR
  RUN["Completed run"] --> REF["Reflection<br/>(cheap model)"]
  REF --> MP["Memory proposals"]
  REF --> SP["Skill proposals"]
  MP --> REVIEW{"Owner reviews<br/>web or Telegram"}
  SP --> REVIEW
  REVIEW -- approve --> ACTIVE["Active memory / skill<br/>new version + provenance"]
  REVIEW -- reject --> LOG["Journey log"]
  ACTIVE --> CTX["Injected into future runs<br/>core memory + skill index"]
  CTX --> RUN
```

Core memory is small and always in the prompt. The archive is searchable and loaded on demand. Skills inject only their name and description; the body loads when the agent calls `skill_view`. Every version is kept, so any change can be diffed and rolled back.

### 6.5 Schedules

A heartbeat (pg_cron calling `/api/cron/tick`, plus the in-process loop) looks for due schedules. Due rows are claimed with a row lock inside one transaction that also creates the run and advances `next_run_at`, so overlapping ticks can't fire twice. A fire more than 1 hour late (server asleep or down) is logged as `schedule_missed` instead of running stale work.

### 6.6 Deployment shapes

| Shape | For | Database | Cost |
| --- | --- | --- | --- |
| **Docker** (`install.sh`) | Laptop, home server, VPS | Bundled Postgres + pgvector | Free |
| **Render + Supabase** (`render.yaml`) | Always-on from anywhere | Supabase Postgres | Free tier (sleeps) or Starter |
| **Manual** | Custom hosts | Any Postgres 15+ with `vector`, `pg_trgm` | — |

### 6.7 Code layout

npm-workspace TypeScript monorepo:

| Package | Responsibility |
| --- | --- |
| `apps/web` | Next.js 15 (React 19, Tailwind 4): dashboard, API routes, in-process worker |
| `apps/cli` | `pocket-agent` CLI over HTTP: login, ask, chat, runs, show, cancel |
| `packages/core` | Agent loop, model resolution, LLM client, context building, reflection |
| `packages/tools` | The 26 tools, SSRF guard, risk classes |
| `packages/db` | Drizzle schema (20 tables), migrations runner |
| `packages/shared` | Env access + validation, provider presets, time and crypto helpers |

---

## 7. Feature specifications

Each feature lists what it does, requirements (**MUST** for v1.0, **SHOULD** if cheap, **LATER** for a named phase), and its status today.

Status key: ✅ verified locally · 🟡 built, not verified · ⬜ not built · 🚀 verified live.

### 7.1 Install and onboarding

One command takes a person from nothing to a working agent.

```bash
curl -fsSL https://raw.githubusercontent.com/sohangujari/pocket-agent/main/install.sh | bash
```

| Requirement | Level | Status |
| --- | --- | --- |
| Checks git, openssl and a running Docker, with a clear fix for each failure | MUST | ✅ |
| Clones to `~/pocket-agent` or uses the current checkout; re-running updates | MUST | ✅ |
| Generates `AUTH_SECRET`, `MASTER_KEY`, `CRON_SECRET`, `SETUP_TOKEN`; never replaces existing ones | MUST | ✅ |
| `.env` is owner-readable only (mode 600) | MUST | ✅ |
| Wizard: provider menu (6 providers), hidden key input, timezone, optional Telegram token | MUST | ✅ |
| Choosing a provider also sets its default model roles | MUST | ✅ |
| Waits for health, then prints URL, setup token and everyday commands | MUST | ✅ |
| `--yes` (no questions) and `--no-start` (configure only) | MUST | ✅ |
| First visit: setup token + password; then a short checklist (add model → send first task) | SHOULD | ⬜ |
| "Test connection" button for each provider key in Settings | SHOULD | ✅ |
| `pocket` wrapper commands: `pocket update`, `pocket logs`, `pocket stop`, `pocket backup` | SHOULD | ⬜ |
| Windows: documented WSL path | SHOULD | ⬜ |
| Render one-click deploy button in the README | SHOULD | ⬜ |

### 7.2 Authentication and ownership

| Requirement | Level | Status |
| --- | --- | --- |
| Single owner, no email anywhere | MUST | ✅ |
| First-run password: scrypt hash, HS256 session cookie (HttpOnly, 30 days) | MUST | ✅ |
| Owner claim is one atomic insert; a second setup is impossible | MUST | ✅ (concurrency test) |
| `SETUP_TOKEN` required in production, checked in constant time | MUST | ✅ |
| Provider keys encrypted with AES-256-GCM under `MASTER_KEY`; ciphertext carries a version byte for rotation | MUST | 🟡 (version byte ⬜) |
| CLI and API use bearer tokens created in Settings → API keys | MUST | 🟡 |
| Login rate limiting (5 attempts / 15 min per IP) | MUST | ✅ |
| "Log out everywhere" and active session list | SHOULD | ⬜ |
| Passkey sign-in | LATER (Phase 9) | ⬜ |

### 7.3 Chat and runs

| Requirement | Level | Status |
| --- | --- | --- |
| Prompt → queued run → worker → streamed events (text, tool calls, results, todos, approvals, usage) | MUST | 🟡 |
| Run states as in §6.3 | MUST | 🟡 |
| Lease-based claiming with `SKIP LOCKED`; stale-run reclaim | MUST | 🟡 |
| **Tool-call ledger:** each call recorded `started`/`finished`; on resume, a `started` non-idempotent call is not repeated; the owner is asked instead (`tool_outcome_unknown`) | MUST | ⬜ |
| Reconnect replays by `after=seq`; Lite mode polls | MUST | 🟡 |
| Cancel from any client | MUST | 🟡 |
| Budgets: steps, tokens, **USD per run, USD per day** | MUST | 🟡 (USD ⬜) |
| Token deltas batched before writing to `run_events` | MUST | ⬜ |
| Markdown answers render tables, code, lists; links limited to http(s)/mailto | MUST | ✅ |
| Animated logo while the agent works | — | ✅ |
| Run trace page: every step, input, output, timing, cost | MUST | 🟡 |
| Fork a run from step N with a new instruction or model | LATER (Phase 11) | ⬜ |

### 7.4 Tools and risk policy

26 tools in 8 groups:

| Group | Tools |
| --- | --- |
| Web (4) | `web_search`, `web_fetch`, `http_request`, `vision_analyze` |
| Files (4) | `file_read`, `file_write`, `file_list`, `artifact_save` |
| Memory (6) | `memory_add`, `memory_list`, `memory_search`, `memory_update`, `memory_remove`, `memory_propose` |
| Skills (4) | `skill_create`, `skill_list`, `skill_view`, `skill_update` |
| Automation (4) | `schedule_create`, `schedule_list`, `schedule_delete`, `todo_write` |
| Sessions (1) | `session_search` |
| System (1) | `terminal` (off unless `EXEC_BACKEND` is set) |
| Agent (2) | `delegate_task`, `clarify` |

**Risk is decided by side effect, not by tool name:**

| Class | Code risk | Default (`APPROVAL_MODE=writes`) | Tools |
| --- | --- | --- | --- |
| Read-only | `safe` | Runs automatically | web_search, web_fetch, vision_analyze, file_read/list, memory_list/search, skill_list/view, schedule_list, session_search, clarify, http_request (GET) |
| Internal write | `safe` | Runs automatically, audit-logged | file_write, artifact_save, todo_write, memory_propose, delegate_task (children are gated individually) |
| Persistent self-change | `caution` | Needs approval | memory_add/update/remove, skill_create/update, schedule_create/delete |
| Outbound side effect | `caution` | Needs approval | http_request (non-GET), channel sends |
| Code execution | `dangerous` | Needs approval, sandbox only | terminal |

`APPROVAL_MODE=dangerous` gates only code execution; `never` turns approvals off (not recommended). A unit test asserts every tool's class matches this table.

| Requirement | Level | Status |
| --- | --- | --- |
| Risk table enforced by test | MUST | ✅ |
| Per-call risk (`riskOf`) for tools whose risk depends on arguments | MUST | ✅ |
| Audit-log entry for every internal write | MUST | ⬜ |
| `terminal` only through an isolated sandbox (E2B) in production; local exec refused when `NODE_ENV=production` | MUST | ⬜ |
| Tool output wrapped and labelled as untrusted in the prompt | MUST | 🟡 |
| MCP server manager (HTTP/SSE) | LATER (Phase 10) | ⬜ |
| Browser automation backend | LATER (Phase 10) | ⬜ |

### 7.5 Approvals

| Requirement | Level | Status |
| --- | --- | --- |
| Approval cards on web with tool, arguments and risk | MUST | 🟡 |
| Telegram inline buttons and Discord buttons | MUST | 🟡 |
| First decision wins across all surfaces (enforced by a conditional update in the database) | MUST | 🟡 (needs race test) |
| Rejected calls tell the model not to retry without asking | MUST | ✅ |
| Opt-in auto-approve per class (e.g. "memory writes") | SHOULD | ⬜ |
| Signed one-time approval links in notifications | LATER (Phase 9) | ⬜ |
| Web Push approvals | LATER (Phase 9) | ⬜ |

### 7.6 Memory

| Requirement | Level | Status |
| --- | --- | --- |
| Core memory (agent + user) with a size budget (2,200 chars); overflow forces a consolidation proposal, never a silent drop | MUST | 🟡 |
| Searchable archive (`pg_trgm`, optional embeddings) | MUST | 🟡 |
| Every entry records provenance: run, message or tool output it came from | MUST | 🟡 |
| Versions with diff and one-tap rollback | MUST | 🟡 |
| Pending-review queue on web and Telegram | MUST | 🟡 |
| Weekly memory review job: merge duplicates, flag stale facts | LATER (Phase 10) | ⬜ |
| User model: inferred preferences with confidence, visible and editable | LATER (Phase 10) | ⬜ |

### 7.7 Skills

| Requirement | Level | Status |
| --- | --- | --- |
| Index (name + description) injected; body loaded on demand via `skill_view` | MUST | 🟡 |
| Proposed from successful runs; activated only on approval | MUST | 🟡 |
| Versioned; usage recorded in `skill_usage` | MUST | 🟡 |
| Skill bodies scanned for injection before activation | MUST | ⬜ |
| Per-skill analytics: success rate, average cost, last failure | LATER (Phase 11) | ⬜ |
| Skill tests: examples that new versions must pass before activation | LATER (Phase 12) | ⬜ |
| Import/export in the Agent Skills format | LATER (Phase 10) | ⬜ |

### 7.8 Schedules and reminders

| Requirement | Level | Status |
| --- | --- | --- |
| One-time and recurring (cron), in the owner's timezone (default `Asia/Kolkata`) | MUST | 🟡 |
| Natural language: "remind me today at 1:28 PM", "every weekday at 9" | MUST | 🟡 |
| One-time reminders disable after firing | MUST | ✅ |
| Exactly-once firing: row lock + run created in the same transaction | MUST | ✅ (needs concurrency test) |
| Unique fire key (`schedule_id + scheduled_for`) as a database backstop | MUST | ⬜ |
| Missed fires: catch up once if < 1 h late, otherwise log `schedule_missed` | MUST | ✅ |
| Delivery to web, Telegram or Discord | MUST | 🟡 |
| Sticky in-chat toast confirms a created reminder | MUST | 🟡 |
| Event triggers (RSS, webhook, email, price change) | LATER (Phase 12) | ⬜ |

### 7.9 Channels

| Requirement | Level | Status |
| --- | --- | --- |
| Telegram webhook: messages, `/ask`, `/new`, approval buttons; secret-token check | MUST | 🟡 |
| Discord HTTP interactions: ed25519 signature, deferred response + follow-up | MUST | 🟡 |
| Allowlists deny by default; unknown users are ignored silently | MUST | 🟡 |
| Long answers chunked to each platform's limit | MUST | 🟡 |
| Results return to the originating channel | MUST | 🟡 |
| Telegram voice notes in (speech-to-text) and voice replies out | LATER (Phase 10) | ⬜ |
| Slack, WhatsApp Cloud API, email, signed generic webhook | LATER (Phase 10) | ⬜ |

### 7.10 Models and providers

| Provider | Base URL | Key |
| --- | --- | --- |
| OpenAI | `api.openai.com/v1` | `OPENAI_API_KEY` |
| Anthropic | `api.anthropic.com/v1` (OpenAI-compatible) | `ANTHROPIC_API_KEY` |
| Google Gemini | `generativelanguage.googleapis.com/v1beta/openai` | `GEMINI_API_KEY` |
| Z.ai (GLM) | `api.z.ai/api/paas/v4` | `ZAI_API_KEY` |
| OpenRouter | `openrouter.ai/api/v1` | `OPENROUTER_API_KEY` |
| NVIDIA NIM | `integrate.api.nvidia.com/v1` | `NVIDIA_API_KEY` |
| Custom | any OpenAI-compatible `/v1` (Ollama, vLLM, LM Studio, self-hosted NIM) | `CUSTOM_LLM_API_KEY` |

| Requirement | Level | Status |
| --- | --- | --- |
| Per-role models: main, fast, summary, vision, review, embedding | MUST | 🟡 |
| Fallback chain per role; if every provider fails, the run fails with each error in the trace | MUST | 🟡 |
| Configured in the UI; keys in the UI override env keys | MUST | 🟡 |
| Model IDs are never hard-coded in docs; the UI accepts any ID | MUST | ✅ |
| Price table per model for USD budgets and forecasts | MUST | ⬜ |
| Route simple steps to the fast model automatically | LATER (Phase 11) | ⬜ |

### 7.11 Files and artifacts

| Requirement | Level | Status |
| --- | --- | --- |
| Workspace files (read/write/list) confined to the workspace root; symlinks and `..` rejected | MUST | 🟡 (traversal suite ⬜) |
| Artifacts (tables, reports) saved per session, viewable and downloadable | MUST | 🟡 |
| Storage in Supabase Storage, falling back to Postgres | MUST | 🟡 |

### 7.12 Subagents

| Requirement | Level | Status |
| --- | --- | --- |
| `delegate_task` runs a child run with a scoped toolset, up to `DELEGATION_CONCURRENCY` at once | MUST | 🟡 |
| Child tool calls pass through the same approval gate | MUST | ✅ |
| Depth limit to stop runaway delegation | MUST | 🟡 |
| Named specialist agents (Researcher, Coder, Ops) with their own memory | LATER (Phase 12) | ⬜ |

### 7.13 Dashboard, design system and brand

**Design system** (`apps/web/src/app/globals.css`): neutral zinc surfaces, one indigo accent (`#4f46e5` light / `#818cf8` dark), Inter only, crisp 1px borders, 6–16px radii, quiet shadows, sentence-case labels. Light and dark themes; Lite mode removes blur, gradients, shadows and animation.

**Brand:** the "pocket buddy", a glossy indigo character with pill eyes peeking out of a pocket. It's the in-app mark, favicon and PWA icon (light lavender squircle). While the agent works, the buddy bobs and blinks; this respects reduced-motion and Lite mode.

**Screens:** Overview · Chat · Sessions · Run trace · Memory · Skills · Schedules · Files · Journey · Channels · Tools · Settings (Profile, Models, Providers, API keys, Channels, System).

| Requirement | Level | Status |
| --- | --- | --- |
| Usable at 360 px; bottom navigation on mobile | MUST | ✅ |
| Command palette (⌘K) | MUST | 🟡 |
| Keyboard shortcuts for approve/reject | SHOULD | ⬜ |
| Accessible: labels, focus rings, contrast AA, reduced motion | MUST | 🟡 (audit ⬜) |
| Hindi and other Indian languages in the UI | LATER (Phase 9) | ⬜ |
| Per-screen layout pass for Memory, Skills, Schedules, Channels, Settings | SHOULD | ⬜ |

### 7.14 CLI and API

**CLI** (`pocket-agent`): `login`, `logout`, `health`, `ask`, `chat`, `runs`, `show`, `cancel`.

**API:**

| Area | Routes |
| --- | --- |
| Runs (token auth) | `POST /api/v1/runs`, `GET /api/v1/runs/:id`, `GET /api/v1/runs/:id/events` (SSE), `POST /api/v1/runs/:id/cancel`, `POST /api/v1/approvals/:id` |
| OpenAI-compatible | `POST /api/v1/chat/completions` |
| Dashboard (cookie auth) | chat, sessions, memory, skills, schedules, files, providers, keys, settings, channels, approvals |
| Webhooks (signature auth) | `/api/telegram/webhook`, `/api/discord/interactions`, `/api/cron/tick` |
| Public | `/api/health`, `/api/auth/login`, `/api/auth/setup` |

| Requirement | Level | Status |
| --- | --- | --- |
| Every route is authenticated, signature-checked or on the public allowlist; a test enumerates routes and fails otherwise | MUST | ⬜ |
| `--json` output on every CLI command | SHOULD | ⬜ |
| Single-file CLI binary | LATER (Phase 9) | ⬜ |
| Agent-to-agent (A2A) endpoint | LATER (Phase 10) | ⬜ |

### 7.15 Observability and cost

| Requirement | Level | Status |
| --- | --- | --- |
| `usage_ledger` row per model call: tokens, USD, model, run | MUST | 🟡 |
| Health endpoint reports DB status **and migration version** | MUST | 🟡 (version ⬜) |
| Audit log for logins, approvals, settings, internal writes | MUST | 🟡 |
| Cost dashboard: today, this week, per run, per skill | SHOULD | ⬜ |
| Cost forecast before long tasks | LATER (Phase 11) | ⬜ |
| Weekly digest: what it did, learned, cost and failed | LATER (Phase 12) | ⬜ |

---

## 8. Non-functional requirements

| Area | Target |
| --- | --- |
| Performance | ≤150 KB initial JS, ≤80 KB Lite; Lighthouse ≥90; FCP ≤1.8 s on 4G |
| Cold start | Queued → first token ≤20 s on a sleeping free instance; ≤3 s warm |
| Devices | 360 px, 2 GB RAM, ARMv7 Android Chrome; iOS Safari PWA via event replay |
| Reliability | ≥95% resume success on killed runs; SSE heartbeat every 15 s through proxies |
| Durability | No accepted prompt is ever lost; no non-idempotent tool runs twice |
| Storage | Token-delta batching; `run_events` compacted after 30 days; fits Supabase free (500 MB) for a year of daily use |
| Cost | Per-run and per-day USD caps; reflection on the cheap model |
| Accessibility | WCAG 2.1 AA contrast; keyboard reachable; reduced motion honoured |
| Install | Fresh machine to first chat in under 10 minutes |
| Portability | Any Postgres 15+ with `vector` and `pg_trgm`; no vendor lock-in for models |

## 9. Security model

**Assets:** provider keys, the owner's memory and files, the ability to act (HTTP, schedules, shell), and the dashboard session.

**Trust boundaries:** anything from the internet (web pages, fetched files, channel messages from non-allowlisted users, model output that quotes them) is untrusted data and can never authorise an action.

| Threat | Mitigation | Status |
| --- | --- | --- |
| Stranger claims a fresh deployment | `SETUP_TOKEN` + atomic owner claim | ✅ |
| Password brute force | Login rate limiting | ✅ |
| SSRF to cloud metadata or the LAN | Resolve DNS, block private/loopback/link-local/CGNAT/IPv4-mapped IPs, re-check every redirect | ✅ |
| DNS rebinding between check and connect | Pin the resolved IP in the HTTP dispatcher | ⬜ |
| Prompt injection from a web page ("remember X", "POST to Y") | Persistent self-change and outbound actions need approval; tool output labelled untrusted | ✅ (policy) / 🟡 (labelling) |
| Malicious skill body | Injection scan before activation | ⬜ |
| Path traversal in file tools | Resolve real path, confine to workspace | 🟡 |
| Shell escape | `terminal` only in an isolated sandbox in production | ⬜ |
| Key theft from the database | AES-256-GCM under `MASTER_KEY`; keys never sent to the client | ✅ |
| `MASTER_KEY` loss | Installer never rotates it; documented offline backup | ✅ / backup drill ⬜ |
| Forged webhooks | Telegram secret token, Discord ed25519, `CRON_SECRET` | 🟡 |
| XSS via model output | No raw HTML in the markdown renderer; links limited to http(s)/mailto | ✅ |
| Unauthenticated API route | Route-auth enumeration test | ⬜ |

## 10. Improvement backlog

Everything known that should change, ranked. **P0** blocks v1.0, **P1** should land before v1.0, **P2** after.

| # | Improvement | Why | Priority | Effort | Phase |
| --- | --- | --- | --- | --- | --- |
| 1 | Tool-call ledger + idempotent resume | Without it a crash can repeat a POST or schedule | P0 | M | 2 |
| 2 | USD budgets per run and per day, with a model price table | Cost safety is a core promise | P0 | M | 2 |
| 3 | Concurrency tests for owner claim and schedule locking | The fixes exist but nothing proves them | P0 | S | 1, 5 |
| 4 | Render deploy + pg_cron heartbeat, verified live | Nothing is live yet | P0 | M | 1 |
| 5 | Sandbox-only `terminal` in production | Shell on a shared host is critical risk | P0 | M | 3 |
| 6 | Route-auth enumeration test | Catches any new unprotected route | P0 | S | 3 |
| 7 | Login rate limiting | Basic brute-force protection | P0 | S | 1 |
| 8 | Token-delta batching + 30-day compaction | Free Supabase storage fills up otherwise | P1 | M | 2 |
| 9 | Unique schedule fire key | Database backstop for exactly-once | P1 | S | 5 |
| 10 | Audit log for internal writes | Promised by the risk policy | P1 | S | 3 |
| 11 | DNS-rebinding pin | Closes the last SSRF gap | P1 | S | 3 |
| 12 | Path-traversal and injection test suites | Release criteria | P1 | S | 3 |
| 13 | Skill-body injection scan | Skills are injected into prompts | P1 | S | 4 |
| 14 | Health shows migration version | Catch half-migrated deploys | P1 | S | 1 |
| 15 | Backup script + restore drill | `MASTER_KEY` + DB are the whole product | P1 | S | 8 |
| 16 | Provider "test connection" button | Most first-run failures are bad keys | P1 | S | 1 |
| 17 | Bundle budget + Lighthouse in CI | G5 must be enforced, not hoped | P1 | S | 7 |
| 18 | Playwright E2E: login, chat, approval, 360 px | Catch UI regressions | P1 | M | 7 |
| 19 | Layout pass for Memory, Skills, Schedules, Channels, Settings | Only shared styles were redesigned | P1 | M | 7 |
| 20 | Remove the 33 `any` lint warnings | Type safety, quieter CI | P2 | S | 8 |
| 21 | `pocket` wrapper commands (update, logs, stop, backup) | Day-two operations | P2 | S | 8 |
| 22 | Web Push, offline outbox, signed approval links | Reach without Telegram | P2 | M | 9 |
| 23 | Hindi UI strings | Primary market | P2 | M | 9 |
| 24 | MCP manager, voice notes, WhatsApp | Highest-value Hermes parity items | P2 | L | 10 |
| 25 | Run fork / time travel, explainable memory, skill analytics | Differentiators | P2 | L | 11 |

Effort: **S** ≤1 day · **M** 2–4 days · **L** 1–2 weeks.

---

## 11. Phased roadmap

Rule: don't start a phase until the previous phase's exit tests pass. Phases 0–8 make v1.0 (about 4–5 weeks of focused work); 9–12 come after a month of daily use.

```mermaid
gantt
  dateFormat YYYY-MM-DD
  title Pocket Agent roadmap (estimates)
  section v1.0
  P0 Safety net           :done,   p0, 2026-11-17, 2026-12-14
  P1 Live foundation      :active, p1, 2026-12-15, 3d
  P2 Agent core           :        p2, after p1, 4d
  P3 Tools and safety     :        p3, after p2, 4d
  P4 Memory and skills    :        p4, after p3, 3d
  P5 Schedules            :        p5, after p4, 2d
  P6 Channels             :        p6, after p5, 3d
  P7 UI, PWA, perf        :        p7, after p6, 3d
  P8 Hardening + dogfood  :        p8, after p7, 10d
  section After v1.0
  P9 Any-device reach     :        p9, after p8, 10d
  P10 Hermes parity       :        p10, after p9, 21d
  P11 Differentiators     :        p11, after p10, 15d
  P12 Autonomy            :        p12, after p11, 20d
```

### Phase 0 — Safety net ✅ shipped

**Goal:** the code is safe from loss and every push is checked.

- ✅ Git, CI (lint, typecheck, unit, build, integration on Postgres)
- ✅ Zod env validation at boot
- ✅ `ScriptedProvider` fake LLM for deterministic tests
- ✅ Integration smoke test: a run reaches `completed`

### Phase 1 — Install and live foundation (1–2 days)

**Goal:** a stranger can install it in 10 minutes, and the owner's instance is live on Render.

- ✅ `install.sh` one-command installer with wizard
- ✅ `SETUP_TOKEN` + atomic owner claim
- ✅ Concurrency test: two simultaneous setups, exactly one wins
- ✅ Login rate limiting
- ✅ Health endpoint with migration version
- ✅ Provider "test connection" button
- ⬜ Render deploy from `render.yaml`; pg_cron + pg_net heartbeat to `/api/cron/tick`

**Exit tests:** fresh-machine install under 10 minutes (timed) · second setup returns 409 · health shows the latest migration · cron tick logs every minute on Render.
**Done when:** the live URL works from a phone on mobile data.

### Phase 2 — Agent core reliability (3–4 days)

**Goal:** runs never lose work and never repeat side effects.

- ⬜ Tool-call ledger (`started`/`finished`) and idempotent resume with `tool_outcome_unknown`
- ⬜ Idempotency flag per tool (§7.4 table)
- ⬜ USD budgets per run and per day; model price table
- ⬜ Token-delta batching; 30-day `run_events` compaction job
- ⬜ SSE heartbeat every 15 s

**Exit tests:** `kill -9` at 20 random steps → ≥19 finish correctly, no POST repeated · a run that hits the USD cap ends `budget_exceeded` · event rows per run drop ≥10× with batching.
**Done when:** D7 passes on live infra.

### Phase 3 — Tools and safety (3–4 days)

**Goal:** untrusted content can't cause harm.

- ✅ SSRF guard on resolved IPs + redirect re-checks
- ✅ Risk classes match the policy; default `APPROVAL_MODE=writes`
- ⬜ DNS-rebinding pin
- ⬜ Path-traversal suite; injection suite (web page tries to add memory, schedule, POST)
- ⬜ Audit log for internal writes
- ⬜ `terminal` via E2B sandbox; local exec refused in production
- ⬜ Route-auth enumeration test

**Exit tests:** all three suites green in CI · an injected page produces approval requests, never actions.
**Done when:** D1 passes live with real search and a real model.

### Phase 4 — Memory and skills (3 days)

**Goal:** the learning loop is trustworthy.

- 🟡 Core memory budget + forced consolidation proposals
- 🟡 Reflection creates proposals only
- 🟡 Version diffs and rollback in the UI
- ⬜ Skill-body injection scan
- ⬜ Repeated-correction detection (same correction twice → memory proposal)

**Exit tests:** cross-session recall · overflow at 2,200 chars creates a proposal, drops nothing · rollback restores content and logs a journey event · approved skill reused via `skill_view` with usage recorded · malicious skill body blocked.
**Done when:** D3, D4, D5 pass live.

### Phase 5 — Schedules on real infrastructure (2 days)

**Goal:** reminders fire exactly once, on time, through sleep.

- ✅ Row-locked claiming in one transaction; missed-fire policy
- ⬜ Unique fire key
- ⬜ Concurrency test: two ticks at once → one run
- ⬜ Natural-language parsing tests across timezones and DST

**Exit tests:** a 9 AM weekday schedule fires on 3 consecutive weekdays · a reminder set during sleep fires on wake if < 1 h late, else is logged missed.
**Done when:** D2 and the reminder half of D6 pass live.

### Phase 6 — Channels live (2–3 days)

**Goal:** Telegram and Discord work with real tokens.

- ⬜ Contract tests with recorded payloads (valid/invalid signatures, wrong secret, non-allowlisted user)
- ⬜ Approval race test: Telegram approve vs. web reject at once → one decision
- ⬜ 10,000-character answers chunked correctly
- ⬜ Decide the Discord cold-start policy (§15)

**Exit tests:** `/ask` and `/new` in both · Telegram approval unblocks a run visible on web · scheduled report arrives in Telegram.
**Done when:** D6 passes live.

### Phase 7 — UI, PWA and low-end performance (2 days)

**Goal:** fast and pleasant on a ₹8k phone.

- ✅ Design system redesign, brand logo, loading animation, markdown tables
- ⬜ Layout pass for Memory, Skills, Schedules, Channels, Settings
- ⬜ Bundle budget and Lighthouse in CI
- ⬜ Playwright E2E at 360 px and desktop
- ⬜ Accessibility audit (contrast, focus, labels)

**Exit tests:** ≤150 KB / ≤80 KB Lite · Lighthouse ≥90 · E2E green · manual test on a real 2 GB Android phone.
**Done when:** every D-case works from the phone.

### Phase 8 — Hardening and v1.0 release (3 days + 7-day dogfood)

- ⬜ Backup script and restore drill; `MASTER_KEY` stored offline
- ⬜ `pocket` wrapper commands
- ⬜ Clear the lint warnings
- ⬜ Follow DEPLOY.md on a brand-new Supabase project
- ⬜ 7 days of daily use with no critical bug

**Done when:** every item in §16 is ticked. Tag `v1.0.0`.

### Phase 9 — Any-device reach (~2 weeks)

The device is a remote control, so support every way of reaching it.

| Situation | Plan |
| --- | --- |
| Low-end Android | Lite mode, polling, ≤80 KB, older-browser fallbacks |
| iPhone | PWA + replay on resume; Web Push after "Add to Home Screen" |
| No browser | Telegram; SMS later |
| Desktop | Full UI, ⌘K, approval shortcuts |
| Terminal / Termux | CLI with `--json`; single-file binary |
| Offline | Cached last session; outbox sends prompts when back online |
| Shared computer | Short sessions; log out everywhere |

Features: Web Push for approvals and finished runs · offline outbox · signed one-time approval links · passkeys · Hindi UI.

### Phase 10 — Hermes parity (~3–4 weeks)

Match the strongest open-source personal agent where it matters to daily use:

| Capability | Plan |
| --- | --- |
| Skills that improve during use | Mid-run skill patch proposals when a step fails and is fixed |
| Periodic memory nudges | Weekly memory review: merge duplicates, flag stale facts |
| User modelling | `user_model` table with confidence; visible and editable |
| MCP | MCP server manager (HTTP/SSE) |
| Browser automation | Firecrawl/Browserbase backend with a session vault |
| Terminal backends | E2B first; Daytona/Modal behind the same interface |
| Voice | Telegram voice notes in and out |
| Skills Hub | Import/export in the Agent Skills format |
| Agent-to-agent | A2A endpoint |
| More platforms | Slack, WhatsApp Cloud API, email, signed webhook |

**Benchmark:** the same 10 tasks, same model, on both agents; compare success, steps, tokens and cost.

### Phase 11 — Differentiators (~3 weeks)

Win where the architecture is naturally stronger:

- **Works with every device off.** Server-side, database-backed runs.
- **Run replay and time travel.** Open any past run, fork from step N with a new instruction or model.
- **Approve from anywhere.** One decision across web, Telegram, Discord, push and signed links.
- **Explainable memory.** "Learned from this run, on this date, approved by you", with one-tap undo.
- **Cost control.** Caps, forecasts before long tasks, cheap-model routing for simple steps.
- **Skill analytics.** Success rate, average cost and last failure per skill; low performers flagged.

### Phase 12 — Autonomy (~4 weeks)

- **Goals, not tasks.** "Keep my competitor sheet updated weekly": plans recurring work, tracks and reports.
- **Event triggers.** RSS, webhook, email, price change.
- **Self-evaluation.** A review model checks important outputs before delivery; result shown in the trace.
- **Skill tests.** Examples that new skill versions must pass before activation.
- **Specialist agents.** Researcher, Coder, Ops, each with its own memory and skills.
- **Weekly digest.** What it did, learned, cost and failed.

---

## 12. Testing strategy

| Layer | Tool | Covers | Runs | Today |
| --- | --- | --- | --- | --- |
| Unit | Vitest | time parsing, crypto, Zod schemas, risk table, SSRF guard, markdown | every push | ✅ 41 tests |
| Integration | Vitest + Postgres + ScriptedProvider | agent loop, leases, resume, approvals, memory/skills, schedules | every push | 🟡 4 tests |
| Concurrency | Vitest + Postgres | owner claim, schedule claim, approval race | every push | 🟡 owner claim; schedule + approval pending |
| Contract | Recorded fixtures | Telegram/Discord payloads and signatures, provider response shapes | every push | ⬜ |
| Installer | `expect` script | wizard answers → `.env`; re-run keeps secrets; mode 600 | every push | ✅ manual, ⬜ CI |
| E2E | Playwright | login, chat, approval, memory edit, schedule, 360 px | every PR | ⬜ |
| Performance | Lighthouse CI + bundle check | JS budget, FCP | every PR | ⬜ |
| Chaos | Script | `kill -9` mid-run, DB drop, provider 429/500 | before release | ⬜ |
| Live | Checklist per phase | real tokens, real devices, sleep/wake | per phase | ⬜ |

**Rules**

- No real LLM calls in CI; `ScriptedProvider` keeps tests free and deterministic. One manual `test:live-llm` job for real providers.
- Every bug gets a failing test before its fix.
- Shared fixtures: one owner, 2 providers, 3 memories, 2 skills, 2 schedules.

**Definition of done:** **Built** (compiles, typechecks, unit tests) → **Verified locally** (integration + E2E on Docker Postgres with `ScriptedProvider`) → **Verified live** (deployed with real tokens, live checklist signed). v1.0 ships when every v1 feature is Verified live.

## 13. Success metrics

All are queryable from `runs`, `usage_ledger`, `skill_usage` and `audit_log`. If it can't be queried, it isn't a metric.

| Metric | Target | How measured |
| --- | --- | --- |
| Demo task success | ≥80% across D1–D8 on live infra | each case run 5 times; owner signs off output |
| Resume success | ≥95% | 20 runs killed at random steps, restarted; correct final state, no repeated side effect |
| Install time | < 10 min | timed fresh-machine install |
| Cost per run | median ≤ $0.02, p95 ≤ $0.15 | `usage_ledger` over the dogfood week |
| Daily spend | never above the daily cap | `usage_ledger` by day |
| Learning | ≥5 approved memories and ≥1 reused skill in the dogfood week | `memories`, `skill_usage` |
| Approval latency | median < 2 min from request to decision | `approvals` timestamps |
| Weekly use | used on ≥5 days a week by the owner | `runs` by day |

## 14. Risks

| # | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| 1 | Crash repeats a side effect | Medium | High | Tool-call ledger (Phase 2) |
| 2 | Discord's 3-second reply limit vs. free Render cold starts | High | Medium | Deferred response + heartbeat, or require Starter (§15) |
| 3 | In-process worker dies with the container | High | Medium | Leases + tested resume |
| 4 | `MASTER_KEY` lost → every saved key lost | Low | High | Installer never rotates it; offline backup; versioned ciphertext |
| 5 | Free Supabase storage fills with `run_events` | Medium | Medium | Batching + compaction |
| 6 | Prompt injection via web content | High | High | Approval policy, untrusted labelling, injection suite |
| 7 | Provider model IDs change | High | Low | UI accepts any ID; presets are suggestions |
| 8 | Solo builder scope creep | High | Medium | Phase gates; v1.0 before parity work |
| 9 | Public repo + `curl \| bash` trust | Medium | Medium | Installer is short, readable, does nothing as root; pin to tags after v1.0 |

## 15. Open decisions

| # | Decision | Options | Recommendation | Needed by |
| --- | --- | --- | --- | --- |
| 1 | Discord on a sleeping free instance | (a) prove deferred response works from cold, (b) require Render Starter for Discord | Try (a) in Phase 6; fall back to (b) | Phase 6 |
| 2 | Sandbox for `terminal` | E2B, Daytona, Modal, disabled | E2B; disabled by default | Phase 3 |
| 3 | Five risk classes in code vs. three levels + mapping | Refactor vs. keep mapping | Keep mapping; revisit if a sixth class appears | Phase 3 |
| 4 | Embeddings for memory search | `pg_trgm` only vs. pgvector embeddings | `pg_trgm` for v1; embeddings optional | Phase 4 |
| 5 | Default provider in the installer | OpenRouter vs. NVIDIA NIM (free tier) vs. none | OpenRouter (one key, all models) | Done |
| 6 | Installer pinning | `main` vs. release tags | Tags after v1.0 | Phase 8 |

## 16. Release criteria for v1.0

- [ ] Every v1 feature Verified live; D1–D8 meet §13
- [ ] `SETUP_TOKEN` enforced; owner claim atomic; second setup impossible (tested)
- [ ] Login rate limiting on
- [ ] `EXEC_BACKEND` disabled or sandboxed in production
- [ ] SSRF (incl. redirects, DNS, IPv6), path-traversal, injection and route-auth suites green
- [ ] Tool-call ledger and USD budgets live
- [ ] Bundle ≤150 KB / Lite ≤80 KB; Lighthouse ≥90
- [ ] Backup + restore drill done; `MASTER_KEY` stored offline
- [ ] Fresh install under 10 minutes, timed
- [ ] DEPLOY.md followed on a brand-new Supabase project
- [ ] Discord cold-start decision made and documented
- [ ] 7-day dogfood with no critical bug open

---

## 17. Appendix

### 17.1 Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection |
| `AUTH_SECRET` | yes | Signs session cookies |
| `MASTER_KEY` | yes | Encrypts provider keys; never change it |
| `SETUP_TOKEN` | production | Gates first-run setup |
| `CRON_SECRET` | production | Authenticates `/api/cron/tick` |
| `APP_URL` | yes | Public URL |
| `DEFAULT_TIMEZONE` | no | Default `Asia/Kolkata` |
| `APPROVAL_MODE` | no | `writes` (default), `dangerous`, `never` |
| `EXEC_BACKEND` | no | `disabled` (default) or a sandbox |
| `HTTP_ALLOWLIST` | no | Hosts `http_request` may reach |
| `SEARCH_PROVIDER`, `SEARCH_API_KEY` | no | `tavily`, `brave`, `searxng` |
| `*_API_KEY` | no | Provider keys (UI keys take precedence) |
| `LLM_MAIN`, `LLM_FAST`, … | no | Initial `provider:model` per role |
| `TELEGRAM_*`, `DISCORD_*` | no | Channel credentials and allowlists |
| `MAX_STEPS`, `MAX_RUN_TOKENS` | no | Run budgets |

### 17.2 Glossary

| Term | Meaning |
| --- | --- |
| Run | One execution of the agent loop for one prompt; a database row with a cursor |
| Lease | A worker's time-limited claim on a run, renewed by heartbeat |
| Core memory | Small memory always in the prompt |
| Archive | Searchable long-term memory loaded on demand |
| Skill | A reusable, versioned procedure the agent can load by name |
| Proposal | A suggested memory or skill change waiting for approval |
| Idempotent | Safe to run twice with the same effect (e.g. a GET, overwriting a file) |
| Lite mode | Low-end device mode: no animation, blur or gradients; polling instead of SSE |
| ScriptedProvider | Fake LLM used in tests; returns scripted text and tool calls |
| Verified live | Works on the deployed instance with real tokens, checklist signed |

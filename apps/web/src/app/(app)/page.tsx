import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import {
  approvals,
  getDb,
  journeyEvents,
  runs,
  sessions,
} from "@pocket/db";
import { resolveModels } from "@pocket/core";
import { PageHeader, Stat, StatusChip, SectionTitle, EmptyState } from "@/components/ui";
import { money, num, timeAgo } from "@/lib/format";
import { ArrowRight, Sparkles, Brain, Zap, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

type Stats = {
  runs_total: string;
  runs_week: string;
  completed_week: string;
  approvals_pending: string;
  memories_active: string;
  memories_pending: string;
  skills_active: string;
  skills_pending: string;
  tokens_week: string;
  cost_week: string;
  sessions_total: string;
};

export default async function DashboardPage() {
  const db = getDb();

  const statsRows = (await db.execute(sql`
    select
      (select count(*) from runs)::text as runs_total,
      (select count(*) from runs where created_at > now() - interval '7 days')::text as runs_week,
      (select count(*) from runs where status = 'completed' and created_at > now() - interval '7 days')::text as completed_week,
      (select count(*) from approvals where decision = 'pending')::text as approvals_pending,
      (select count(*) from memories where status = 'active')::text as memories_active,
      (select count(*) from memories where status = 'pending')::text as memories_pending,
      (select count(*) from skills where status = 'active')::text as skills_active,
      (select count(*) from skills where status = 'pending')::text as skills_pending,
      (select coalesce(sum(input_tokens + output_tokens), 0) from usage_ledger where created_at > now() - interval '7 days')::text as tokens_week,
      (select coalesce(sum(cost_usd), 0) from usage_ledger where created_at > now() - interval '7 days')::text as cost_week,
      (select count(*) from sessions)::text as sessions_total
  `)) as unknown as Stats[];

  const stats = statsRows[0] ?? ({} as Stats);

  const recentRuns = await db
    .select({
      id: runs.id,
      status: runs.status,
      input: runs.input,
      createdAt: runs.createdAt,
      tokensUsed: runs.tokensUsed,
      costUsd: runs.costUsd,
      sessionId: runs.sessionId,
      title: sessions.title,
      source: runs.source,
    })
    .from(runs)
    .leftJoin(sessions, eq(runs.sessionId, sessions.id))
    .orderBy(desc(runs.createdAt))
    .limit(6);

  const pending = await db
    .select({
      id: approvals.id,
      toolName: approvals.toolName,
      risk: approvals.risk,
      createdAt: approvals.createdAt,
      runId: approvals.runId,
      sessionId: runs.sessionId,
      title: sessions.title,
    })
    .from(approvals)
    .innerJoin(runs, eq(approvals.runId, runs.id))
    .leftJoin(sessions, eq(runs.sessionId, sessions.id))
    .where(eq(approvals.decision, "pending"))
    .orderBy(desc(approvals.createdAt))
    .limit(4);

  const journey = await db
    .select()
    .from(journeyEvents)
    .orderBy(desc(journeyEvents.createdAt))
    .limit(5);

  let modelReady = true;
  try {
    modelReady = (await resolveModels("main")).length > 0;
  } catch {
    modelReady = false;
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const runsWeek = Number(stats.runs_week ?? 0);
  const completedWeek = Number(stats.completed_week ?? 0);
  const successRate = runsWeek > 0 ? Math.round((completedWeek / runsWeek) * 100) : 0;

  return (
    <div>
      <PageHeader
        title={`${greeting}.`}
        description="Your agent runs on a server, remembers what matters, and keeps working while your devices are asleep."
      />

      {!modelReady && (
        <div className="mb-4 flex flex-col gap-3 rounded-[var(--r-lg)] border border-[color-mix(in_srgb,var(--accent)_25%,var(--hairline))] bg-[var(--accent-soft)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
            <div>
              <p className="text-[0.875rem] font-medium text-[var(--accent-ink)]">
                Connect a model to wake the agent
              </p>
              <p className="mt-0.5 text-[0.78rem] text-[var(--ink-muted)]">
                Add an OpenAI, Claude, Gemini, Z.ai, OpenRouter or NVIDIA NIM key in Settings → Models.
              </p>
            </div>
          </div>
          <Link href="/settings" className="btn btn-sm btn-accent shrink-0">
            Open settings
          </Link>
        </div>
      )}

      <Link
        href="/chat"
        className="hero group flex items-center gap-3 p-4 sm:p-5 transition-colors hover:border-[var(--hairline-strong)]"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--ink)] text-[var(--surface)]">
          <Sparkles className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9rem] font-medium">What should I take care of?</span>
          <span className="block truncate text-[0.78rem] text-[var(--ink-muted)]">
            {Number(stats.runs_total ?? 0) === 0
              ? "Send the first task. It will use tools, show its work, and save what it learns."
              : `${runsWeek} runs this week · ${successRate}% completed · ${money(Number(stats.cost_week ?? 0))} spent`}
          </span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-faint)] transition-transform group-hover:translate-x-0.5" />
      </Link>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Runs this week" value={num(runsWeek)} hint={`${num(Number(stats.runs_total ?? 0))} all time`} />
        <Stat
          label="Memories"
          value={num(Number(stats.memories_active ?? 0))}
          hint={`${num(Number(stats.memories_pending ?? 0))} awaiting review`}
        />
        <Stat
          label="Skills"
          value={num(Number(stats.skills_active ?? 0))}
          hint={`${num(Number(stats.skills_pending ?? 0))} proposed`}
        />
        <Stat label="Tokens this week" value={num(Number(stats.tokens_week ?? 0))} hint={`${num(Number(stats.sessions_total ?? 0))} sessions`} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionTitle title="Recent runs" action="All sessions" href="/sessions" />
          {recentRuns.length === 0 ? (
            <EmptyState
              icon={<Zap className="h-5 w-5" />}
              title="No runs yet"
              description="Your first task will appear here with its full step-by-step trace."
              action={
                <Link href="/chat" className="btn btn-primary">
                  Start a task
                </Link>
              }
            />
          ) : (
            <div className="card divide-y divide-[var(--hairline)] overflow-hidden">
              {recentRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/runs/${run.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-2)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.85rem] font-medium">
                      {run.title ?? run.input ?? "Untitled run"}
                    </p>
                    <p className="mt-0.5 truncate text-[0.72rem] text-[var(--ink-muted)]">
                      {run.source} · {timeAgo(run.createdAt)} · {num(run.tokensUsed)} tokens
                    </p>
                  </div>
                  <StatusChip status={run.status} />
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div>
            <SectionTitle title="Needs you" />
            {pending.length === 0 ? (
              <div className="card flex items-center gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--ok-soft)] text-[var(--ok)]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[0.84rem] font-medium">All clear</p>
                  <p className="text-[0.75rem] text-[var(--ink-muted)]">Risky actions pause here for approval.</p>
                </div>
              </div>
            ) : (
              <div className="card divide-y divide-[var(--hairline)] overflow-hidden">
                {pending.map((item) => (
                  <Link
                    key={item.id}
                    href={item.sessionId ? `/chat/${item.sessionId}` : "/chat"}
                    className="block px-4 py-3 transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[0.82rem] font-medium">{item.toolName}</span>
                      <span className="chip chip-butter">{item.risk}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[0.72rem] text-[var(--ink-muted)]">
                      {item.title ?? "Session"} · {timeAgo(item.createdAt)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div>
            <SectionTitle title="Learning journey" action="Timeline" href="/journey" />
            {journey.length === 0 ? (
              <div className="card flex items-center gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Brain className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[0.84rem] font-medium">Nothing learned yet</p>
                  <p className="text-[0.75rem] text-[var(--ink-muted)]">Approved memories and skills show up here.</p>
                </div>
              </div>
            ) : (
              <div className="card p-4">
                <ol className="relative space-y-4 border-l border-[var(--hairline)] pl-4">
                  {journey.map((event) => (
                    <li key={event.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" />
                      <p className="text-[0.8rem] leading-snug">{event.summary}</p>
                      <p className="mt-0.5 text-[0.68rem] text-[var(--ink-faint)]">
                        {event.type.replaceAll("_", " ")} · {timeAgo(event.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

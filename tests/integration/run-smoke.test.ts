import { afterAll, describe, expect, it, vi } from "vitest";
import { closeDb, getDb, messages, modelRoles, runEvents, runs, sessions } from "@pocket/db";
import { executeRun } from "@pocket/core";
import { buildRegistry } from "@pocket/tools";
import { scriptedProvider } from "../../packages/core/test/scripted-provider.ts";

afterAll(async () => {
  vi.unstubAllGlobals();
  await closeDb();
});

describe("agent run smoke test (ScriptedProvider)", () => {
  it("takes a run from queued to completed and records the trace", async () => {
    const provider = scriptedProvider([{ content: "All done.", usage: { input: 20, output: 3 } }]);
    vi.stubGlobal("fetch", provider.fetch);

    const db = getDb();
    // The scripted provider answers no matter which model is configured; this
    // row just needs to resolve to a provider that has a key (OPENAI_API_KEY
    // is set to a dummy value by scripts/test-integration.mjs).
    await db
      .insert(modelRoles)
      .values({ role: "main", provider: "openai", model: "gpt-4.1-mini", fallback: [] });
    const [session] = await db.insert(sessions).values({ title: "smoke" }).returning();
    const [run] = await db
      .insert(runs)
      .values({ sessionId: session.id, input: "Say done", status: "queued" })
      .returning();

    await db.insert(messages).values({
      sessionId: session.id,
      role: "user",
      content: "Say done",
    });

    await executeRun(run.id, buildRegistry());

    const [finished] = await db.select().from(runs).where((t) => t.id === run.id);
    expect(finished.status).toBe("completed");
    expect(finished.tokensUsed).toBe(23);
    expect(provider.calls).toBe(1);

    const events = await db.select().from(runEvents);
    const types = events.map((e) => e.type);
    expect(types).toContain("run_started");
    expect(types).toContain("step_started");
    expect(types).toContain("done");

    const rows = await db.select().from(messages);
    const assistant = rows.find((m) => m.role === "assistant");
    expect(assistant?.content).toBe("All done.");
  });
});

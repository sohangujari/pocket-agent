import { afterAll, describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";
import { closeDb, getMigrationStatus, getSql } from "@pocket/db";
import {
  checkLoginLimit,
  clearLoginFailures,
  getSetting,
  recordLoginFailure,
} from "@pocket/core";
import { verifyPasswordHash } from "@pocket/shared/crypto";
import { claimDashboardPassword } from "../../apps/web/src/lib/auth.ts";

afterAll(async () => {
  await closeDb();
});

describe("health migration status", () => {
  it("reports the latest migration applied to the database", async () => {
    const files = readdirSync(path.resolve(process.cwd(), "supabase/migrations"))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    const status = await getMigrationStatus();
    expect(status.latest).toBe(files.at(-1));
    expect(status.appliedCount).toBe(files.length);
    expect(status.latestAppliedAt).toBeTruthy();

    const sql = getSql();
    const [table] = await sql<{ relrowsecurity: boolean }[]>`
      select relrowsecurity from pg_class where relname = 'login_attempts'
    `;
    expect(table.relrowsecurity).toBe(true);
  });
});

describe("owner claim concurrency", () => {
  it("lets exactly one of two simultaneous setups win", async () => {
    const sql = getSql();
    await sql`delete from settings where key = 'owner_password_hash'`;

    const passwords = ["first-password-123", "second-password-456"];
    const results = await Promise.all(passwords.map((p) => claimDashboardPassword(p)));

    expect(results.filter(Boolean)).toHaveLength(1);

    const stored = await getSetting<string>("owner_password_hash", "");
    const winner = results[0] ? passwords[0] : passwords[1];
    const loser = results[0] ? passwords[1] : passwords[0];
    expect(verifyPasswordHash(winner, stored)).toBe(true);
    expect(verifyPasswordHash(loser, stored)).toBe(false);

    await sql`delete from settings where key = 'owner_password_hash'`;
  });
});

describe("login rate limiting", () => {
  const ip = "198.51.100.42";
  const otherIp = "198.51.100.43";

  it("locks an IP after 5 failures in 15 minutes and starts fresh after expiry", async () => {
    await clearLoginFailures(ip);
    await clearLoginFailures(otherIp);

    expect((await checkLoginLimit(ip)).allowed).toBe(true);

    for (let i = 0; i < 4; i++) await recordLoginFailure(ip);
    expect((await checkLoginLimit(ip)).allowed).toBe(true);

    await recordLoginFailure(ip);
    const locked = await checkLoginLimit(ip);
    expect(locked.allowed).toBe(false);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);
    expect(locked.retryAfterSeconds).toBeLessThanOrEqual(15 * 60);

    // Other addresses are unaffected.
    expect((await checkLoginLimit(otherIp)).allowed).toBe(true);

    // Once the 15-minute window ends the IP can try again.
    const later = new Date(Date.now() + 15 * 60 * 1000 + 1000);
    expect((await checkLoginLimit(ip, later)).allowed).toBe(true);

    // A new failure after the window starts a fresh count at 1.
    const sql = getSql();
    await sql`update login_attempts set window_started_at = now() - interval '16 minutes' where ip = ${ip}`;
    await recordLoginFailure(ip);
    expect((await checkLoginLimit(ip)).allowed).toBe(true);
    const [row] = await sql<{ failures: number }[]>`
      select failures from login_attempts where ip = ${ip}
    `;
    expect(row.failures).toBe(1);

    // A correct password clears the counter.
    await clearLoginFailures(ip);
    expect((await checkLoginLimit(ip)).allowed).toBe(true);
  });
});

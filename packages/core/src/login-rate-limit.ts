import { eq, sql } from "drizzle-orm";
import { getDb, loginAttempts } from "@pocket/db";

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type LoginLimit = {
  allowed: boolean;
  retryAfterSeconds: number;
};

/**
 * Check whether this IP may try a password. Five failures inside 15 minutes
 * lock the IP until the window that started with the first failure expires.
 */
export async function checkLoginLimit(ip: string, now = new Date()): Promise<LoginLimit> {
  const db = getDb();
  const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.ip, ip)).limit(1);
  if (!row) return { allowed: true, retryAfterSeconds: 0 };

  const elapsed = now.getTime() - new Date(row.windowStartedAt).getTime();
  if (elapsed >= LOGIN_WINDOW_MS) return { allowed: true, retryAfterSeconds: 0 };
  if (row.failures < LOGIN_MAX_ATTEMPTS) return { allowed: true, retryAfterSeconds: 0 };

  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((LOGIN_WINDOW_MS - elapsed) / 1000)),
  };
}

/** Record one wrong password. Starts a fresh window if the old one expired. */
export async function recordLoginFailure(ip: string): Promise<void> {
  const db = getDb();

  // Atomic upsert against the database clock, so concurrent requests accumulate.
  await db.execute(sql`
    insert into login_attempts (ip, failures, window_started_at)
    values (${ip}, 1, now())
    on conflict (ip) do update set
      failures = case
        when login_attempts.window_started_at < now() - interval '15 minutes' then 1
        else login_attempts.failures + 1
      end,
      window_started_at = case
        when login_attempts.window_started_at < now() - interval '15 minutes' then now()
        else login_attempts.window_started_at
      end
  `);
}

/** A correct password clears the failure counter for that IP. */
export async function clearLoginFailures(ip: string): Promise<void> {
  const db = getDb();
  await db.delete(loginAttempts).where(eq(loginAttempts.ip, ip));
}

import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, getMigrationStatus } from "@pocket/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  try {
    const db = getDb();
    await db.execute(sql`select 1`);

    try {
      const migrations = await getMigrationStatus();
      return NextResponse.json({
        ok: true,
        db: "up",
        migration: migrations.latest,
        migrations,
        latencyMs: Date.now() - started,
        time: new Date().toISOString(),
      });
    } catch (error) {
      return NextResponse.json(
        {
          ok: false,
          db: "up",
          migration: null,
          error:
            "Database is reachable but migrations have not been applied. Run `npm run db:migrate`.",
          detail: error instanceof Error ? error.message : "unknown",
          latencyMs: Date.now() - started,
          time: new Date().toISOString(),
        },
        { status: 503 },
      );
    }
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        db: "down",
        error: error instanceof Error ? error.message : "unknown",
        time: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { checkLoginLimit, clearLoginFailures, recordLoginFailure } from "@pocket/core";
import { ensureBootstrap } from "@/lib/bootstrap";
import { passwordConfigured, setSessionCookie, verifyPassword } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Best-effort client IP; Render and other proxies set X-Forwarded-For. */
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first.slice(0, 128);
  return request.headers.get("x-real-ip")?.trim().slice(0, 128) || "unknown";
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { password?: string };

  if (!(await passwordConfigured())) {
    return NextResponse.json(
      {
        error: "This dashboard has no password yet. Set one to continue.",
        setupRequired: true,
      },
      { status: 409 },
    );
  }

  const ip = clientIp(request);
  try {
    const limit = await checkLoginLimit(ip);
    if (!limit.allowed) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
      return NextResponse.json(
        {
          error: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }
  } catch (error) {
    console.error("[login] rate limit check", error);
    return NextResponse.json(
      { error: "Could not check sign-in right now. Try again shortly." },
      { status: 503 },
    );
  }

  if (!body.password || !(await verifyPassword(body.password))) {
    await recordLoginFailure(ip).catch((error) => {
      console.error("[login] rate limit record", error);
    });
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }

  await clearLoginFailures(ip).catch(() => {
    /* failing open here is harmless; the password was correct */
  });
  await ensureBootstrap();
  await setSessionCookie();
  return NextResponse.json({ ok: true });
}

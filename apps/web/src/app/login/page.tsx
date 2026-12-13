import { redirect } from "next/navigation";
import { getSession, passwordState } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";
import { SetupForm } from "@/components/setup-form";
import { Mark } from "@/components/mark";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  if (session) redirect("/");
  const { next } = await searchParams;
  const state = await passwordState();
  const setup = state === "none";

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative hidden lg:flex flex-col justify-between border-r border-[var(--hairline)] p-12 overflow-hidden hero rounded-none">
        <div className="relative flex items-center gap-2.5">
          <Mark className="h-6 w-6" />
          <span className="text-[0.95rem] font-semibold tracking-tight">Pocket Agent</span>
        </div>

        <div className="relative max-w-[440px]">
          <h1 className="display text-[2.5rem]">
            An agent that keeps working after you close the tab.
          </h1>
          <p className="mt-4 text-[0.95rem] leading-relaxed text-[var(--ink-muted)] max-w-[380px]">
            Memory, skills, schedules and real tools, running on a server and driven from
            any device you own.
          </p>
        </div>

        <div className="relative flex items-center gap-4 text-[0.75rem] text-[var(--ink-faint)]">
          <span>Runs on Render</span>
          <span className="h-1 w-1 rounded-full bg-[var(--hairline-strong)]" />
          <span>State in Supabase</span>
          <span className="h-1 w-1 rounded-full bg-[var(--hairline-strong)]" />
          <span>Works on a 2 GB phone</span>
        </div>
      </div>

      <div className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-[400px] fade-in">
          <div className="lg:hidden flex items-center gap-2.5 mb-10">
            <Mark className="h-6 w-6" />
            <span className="text-lg font-semibold tracking-tight">Pocket Agent</span>
          </div>

          {setup ? (
            <>
              <p className="text-[0.75rem] font-medium text-[var(--accent)] mb-1">First run</p>
              <h2 className="display text-[1.6rem] mb-1.5">Set your dashboard password</h2>
              <p className="text-sm text-[var(--ink-muted)] mb-8">
                Choose a password to protect access to this dashboard. You will use it every
                time you sign in.
              </p>

              <SetupForm next={next} />

              <p className="mt-8 text-[0.7rem] leading-relaxed text-[var(--ink-faint)]">
                Stored as a salted scrypt hash in your database. It is never sent anywhere
                else, and it is never written to the logs.
              </p>
            </>
          ) : (
            <>
              <h2 className="display text-[1.6rem] mb-1.5">Welcome back</h2>
              <p className="text-sm text-[var(--ink-muted)] mb-8">
                This instance has a single owner. Enter your password to continue.
              </p>

              <LoginForm next={next} />

              <p className="mt-8 text-[0.7rem] leading-relaxed text-[var(--ink-faint)]">
                Sessions are signed with AUTH_SECRET and stored in an HttpOnly cookie.
                Nothing is sent to a third party.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

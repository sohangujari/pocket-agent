-- Failed dashboard sign-ins per IP address, used for brute-force protection.
-- Window: 5 failures within 15 minutes locks that IP until the window ends.

create table if not exists "login_attempts" (
  "ip" text primary key not null,
  "failures" integer default 0 not null,
  "window_started_at" timestamp with time zone default now() not null
);

--> statement-breakpoint

-- All access is server-side as the Postgres owner; block Supabase anon keys.
alter table "login_attempts" enable row level security;

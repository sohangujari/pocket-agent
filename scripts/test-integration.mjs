/**
 * `npm run test:integration`
 *
 * Creates a throwaway Postgres database, applies every migration to a fresh
 * schema, then runs the integration suite against it. Requires the docker
 * compose database (`docker compose up -d db`) or any Postgres in
 * TEST_DATABASE_URL.
 */
import { spawnSync } from "node:child_process";
import postgres from "postgres";

const url =
  process.env.TEST_DATABASE_URL ?? "postgresql://pocket:pocket@127.0.0.1:5432/pocket_test";
const parsed = new URL(url);
const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));

if (!/^[a-z_][a-z0-9_]*$/i.test(database)) {
  console.error(`Refusing to use unsafe test database name: ${database}`);
  process.exit(1);
}

const adminUrl = new URL(url);
adminUrl.pathname = "/postgres";

async function resetDatabase() {
  const sql = postgres(adminUrl.toString(), { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql.unsafe(`drop database if exists "${database}" with (force)`);
    await sql.unsafe(`create database "${database}"`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function run(command, args, env) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(`\n→ fresh database ${database}`);
try {
  await resetDatabase();
} catch (error) {
  console.error(
    `\nCould not reach ${adminUrl.host}. Start the test database first:\n\n  docker compose up -d db\n\n${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}

const env = {
  DATABASE_URL: url,
  NODE_ENV: "test",
  AUTH_SECRET: "integration-test-auth-secret-0123456789",
  MASTER_KEY: "integration-test-master-key-0123456789",
  CRON_SECRET: "integration-test-cron",
  LEARNING_ENABLED: "false",
  OPENAI_API_KEY: "test-key",
  NEXT_TELEMETRY_DISABLED: "1",
  APP_URL: "http://localhost:3000",
};

console.log("\n→ migrations");
run("npm", ["run", "db:migrate"], env);

console.log("\n→ integration tests");
run("npx", ["vitest", "run", "--config", "vitest.integration.config.ts"], env);

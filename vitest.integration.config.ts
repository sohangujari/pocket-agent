import { defineConfig } from "vitest/config";

/** Integration suite: real Postgres, scripted LLM, no network. */
export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: "default",
  },
});

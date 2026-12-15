/**
 * Builds the Next.js app with `require(esm)` enabled.
 *
 * Tailwind v4's PostCSS plugin loads an ESM-only package; Node 22.11 (and
 * earlier 22.x) refuses that unless `--experimental-require-module` is set.
 * Node 22.12+ enables it by default and accepts the flag as a no-op.
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "package.json"));
const nextBin = path.join(path.dirname(require.resolve("next/package.json")), "dist/bin/next");

const current = (process.env.NODE_OPTIONS ?? "").trim();
const nodeOptions = current.includes("--experimental-require-module")
  ? current
  : `${current} --experimental-require-module`.trim();

const result = spawnSync(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);

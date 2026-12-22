import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
const run = (...args) => execFileSync("pnpm", args, { stdio: "inherit" });
const existing = existsSync(".local/postgres/PG_VERSION");
if (!existing && (existsSync(".local/postgres") || existsSync("apps/api/.env")))
  throw Error(
    "Existing configuration without a known embedded cluster. Inspect before starting.",
  );
if (existing) {
  run("db:start");
  run("--filter", "@medicompare/config", "build");
  run("--filter", "@medicompare/api", "db:generate");
  run("db:migrate");
  run("--filter", "@medicompare/api", "db:admin");
  run("--filter", "@medicompare/api", "db:patient");
  if (!existsSync(".local/api.env") || !existsSync(".local/worker.env"))
    run("db:roles");
} else run("db:setup");
if (process.platform === "darwin" && process.arch === "arm64") run("infra:up");
run("--filter", "@medicompare/api", "exec", "prisma", "migrate", "status");

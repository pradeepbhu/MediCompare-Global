import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseEnv } from "node:util";

function command(cwd, action) {
  return spawnSync(process.execPath, ["scripts/services.mjs", action], {
    cwd,
    encoding: "utf8",
    timeout: 20000,
  });
}

test("Running services reject anonymous clients and CLI output contains no credentials", () => {
  const check = command(process.cwd(), "check");
  assert.equal(check.status, 0);
  assert.match(check.stdout, /OK redis/);
  assert.match(check.stdout, /OK minio/);
  for (const [name, keys] of [
    ["redis", ["REDIS_PASSWORD"]],
    ["storage", ["S3_ACCESS_KEY", "S3_SECRET_KEY"]],
  ]) {
    const env = parseEnv(
      readFileSync(".local/services/" + name + ".env", "utf8"),
    );
    for (const key of keys)
      assert.equal((check.stdout + check.stderr).includes(env[key]), false);
  }
});

test("Isolated runner refuses a foreign PID and preserves invalid credentials", (t) => {
  const cwd = mkdtempSync(".local/services/test-");
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const state = join(cwd, ".local/services");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  mkdirSync(join(cwd, "scripts"));
  for (const file of ["services.mjs", "services-install.mjs"])
    copyFileSync(join("scripts", file), join(cwd, "scripts", file));

  const pid = process.pid;
  const started = execFileSync(
    "/bin/ps",
    ["-p", String(pid), "-o", "uid=,lstart="],
    { encoding: "utf8" },
  ).trim();
  writeFileSync(join(state, "redis.json"), JSON.stringify({ pid, started }));
  const stop = command(cwd, "down");
  assert.equal(stop.status, 1);
  assert.match(stop.stderr, /Unverified redis PID/);

  const example = "REDIS_URL=invalid-placeholder\n";
  const file = join(state, "redis.env");
  writeFileSync(file, example, { mode: 0o600 });
  writeFileSync(join(state, "storage.env"), "", { mode: 0o600 });
  const check = command(cwd, "check");
  assert.equal(check.status, 1);
  assert.match(check.stderr, /Expected generated loopback/);
  assert.equal(readFileSync(file, "utf8"), example);
});

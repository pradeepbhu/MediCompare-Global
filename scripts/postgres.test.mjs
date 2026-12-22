import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

for (const missing of ["apps/api/.env", ".local/admin"]) {
  test(`existing cluster refuses to recreate ${missing}`, (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "mc-preserve-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    mkdirSync(join(cwd, ".local/postgres"), { recursive: true });
    mkdirSync(join(cwd, "apps/api"), { recursive: true });
    const kept = join(
      cwd,
      missing === ".local/admin" ? "apps/api/.env" : ".local/admin",
    );
    writeFileSync(kept, "fixture");
    const run = spawnSync(
      process.execPath,
      [resolve("scripts/postgres.mjs"), "start"],
      { cwd, encoding: "utf8", timeout: 5000 },
    );
    assert.equal(run.status, 1);
    assert.match(run.stderr, /missing credentials/);
    assert.equal(existsSync(join(cwd, missing)), false);
    assert.equal(readFileSync(kept, "utf8"), "fixture");
  });
}

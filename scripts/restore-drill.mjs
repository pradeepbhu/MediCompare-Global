import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import EmbeddedPostgres from "embedded-postgres";

const source = resolve(".local/postgres");
if (
  existsSync(source + "/postmaster.pid") ||
  readFileSync(source + "/PG_VERSION", "utf8").trim() !== "17"
)
  throw Error("Stop the local PostgreSQL 17 cluster before copying");
function checksum(dir) {
  const hash = createHash("sha256");
  for (const item of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (item.isSymbolicLink())
      throw Error("External tablespaces are unsupported");
    if (item.isFile()) {
      const file = resolve(item.parentPath, item.name);
      hash.update(file.slice(dir.length)).update(readFileSync(file));
    }
  }
  return hash.digest("hex");
}
const temp = mkdtempSync(resolve(".local/drill-"));
const copy = temp + "/db";
const password = readFileSync(".local/admin", "utf8");
const instance = new EmbeddedPostgres({
  databaseDir: copy,
  user: "postgres",
  password,
  port: 55433,
  persistent: true,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-h", "127.0.0.1", "-k", temp],
});
try {
  cpSync(source, copy, { recursive: true });
  assert.equal(checksum(source), checksum(copy));
  assert.ok(!existsSync(source + "/postmaster.pid"));
  await instance.start();
  try {
    const client = instance.getPgClient("medicompare_demo", "127.0.0.1");
    await client.connect();
    try {
      assert.equal(
        (await client.query("show data_directory")).rows[0].data_directory,
        copy,
      );
      const {
        rows: [counts],
      } = await client.query(`SELECT
        (SELECT count(*)::int FROM _prisma_migrations WHERE finished_at IS NOT NULL) migrations,
        (SELECT count(*)::int FROM "Organization") organizations,
        (SELECT count(*)::int FROM "Offer") offers,
        (SELECT count(*)::int FROM "CareCase") cases`);
      assert.ok(
        counts.migrations >= 5 &&
          counts.organizations >= 3 &&
          counts.offers >= 2 &&
          counts.cases > 0,
      );
      await client.query("SET ROLE mc_app");
      for (const table of ["CareCase", "EventReceipt", "ConfigRevision"])
        assert.equal(
          (await client.query('SELECT 1 FROM "' + table + '" LIMIT 1'))
            .rowCount,
          0,
        );
      await client.query("RESET ROLE");
      await client.query("SET ROLE mc_api");
      assert.equal(
        (await client.query('SELECT id FROM "CareCase" LIMIT 1')).rowCount,
        0,
      );
      await assert.rejects(client.query('SELECT * FROM "AuditEvent" LIMIT 0'), {
        code: "42501",
      });
      await client.query("RESET ROLE");
      await client.query("SET ROLE mc_worker");
      assert.equal(
        (await client.query('SELECT id FROM "OutboxEvent" LIMIT 1')).rowCount,
        0,
      );
      await assert.rejects(
        client.query('SELECT * FROM "StaffCredential" LIMIT 0'),
        { code: "42501" },
      );
      console.log(
        "Restored copy checksum, seed counts and default RLS verified",
        counts,
      );
    } finally {
      await client.end();
    }
  } finally {
    await instance.stop();
  }
} finally {
  if (!existsSync(copy + "/postmaster.pid")) rmSync(temp, { recursive: true });
}

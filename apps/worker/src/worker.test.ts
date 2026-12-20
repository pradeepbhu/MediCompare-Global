import { Client } from "pg";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deliver, localPool } from "./worker.ts";

test("delivery isolates tenants, tolerates replay and clears pooled scope", async () => {
  const ownerUrl = process.env.DATABASE_URL ?? "";
  if (
    !/^postgresql:\/\/mc_app:[a-zA-Z0-9_-]+@127\.0\.0\.1:55432\/medicompare_demo$/.test(
      ownerUrl,
    )
  )
    throw Error("Expected local synthetic fixture database");
  const owner = new Client({ connectionString: ownerUrl });
  await owner.connect();
  const event = randomUUID();
  const pool = localPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const a = randomUUID(),
      b = randomUUID();
    await owner.query(
      `INSERT INTO "OutboxEvent"(id,"tenantId","caseId",version,status)
      VALUES ($1,$2,$3,1,'REQUESTED')`,
      [event, a, randomUUID()],
    );
    assert.equal(await deliver(client, b), 0);
    assert.equal(
      (await client.query('SELECT id FROM "OutboxEvent" WHERE id=$1', [event]))
        .rowCount,
      0,
    );
    assert.equal(await deliver(client, a), 1);
    await client.query(
      'UPDATE "OutboxEvent" SET "consumedAt"=NULL WHERE id=$1',
      [event],
    );
    assert.equal(await deliver(client, a), 1);
    const count = async () =>
      (
        await client.query('SELECT 1 FROM "EventReceipt" WHERE "eventId"=$1', [
          event,
        ])
      ).rowCount;
    assert.equal(await count(), 1);
    await deliver(client, b);
    assert.equal(await count(), 0);
    await client.query("ROLLBACK");
    assert.ok(
      !(
        await client.query("SELECT current_setting('mc.tenant',true) AS tenant")
      ).rows[0].tenant,
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
    try {
      await owner.query('DELETE FROM "OutboxEvent" WHERE id=$1', [event]);
    } finally {
      await owner.end();
    }
  }
});

test("delivery role cannot access identities, clinical queues, branding or event payload identifiers", async () => {
  const pool = localPool();
  try {
    assert.equal(
      (await pool.query("SELECT current_user AS role")).rows[0].role,
      "mc_worker",
    );
    assert.ok((await pool.query('SELECT id FROM "Organization"')).rowCount);
    for (const table of [
      "User",
      "StaffCredential",
      "Session",
      "Membership",
      "CareCase",
      "ConfigRevision",
      "AuditEvent",
    ]) {
      await assert.rejects(
        pool.query('SELECT * FROM "' + table + '" LIMIT 0'),
        { code: "42501" },
      );
    }
    await assert.rejects(
      pool.query('SELECT "caseId" FROM "OutboxEvent" LIMIT 0'),
      { code: "42501" },
    );
    await assert.rejects(pool.query('DELETE FROM "OutboxEvent" WHERE false'), {
      code: "42501",
    });
  } finally {
    await pool.end();
  }
});

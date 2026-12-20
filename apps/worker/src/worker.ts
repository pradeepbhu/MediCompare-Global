import { Pool, type PoolClient } from "pg";

export function localPool() {
  const url = new URL(process.env.WORKER_DATABASE_URL ?? "file:///invalid");
  if (
    process.env.NODE_ENV === "production" ||
    process.env.DEMO_MODE !== "true" ||
    url.protocol !== "postgresql:" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/medicompare_demo" ||
    url.search ||
    url.port !== "55432" ||
    url.username !== "mc_worker"
  )
    throw Error("Local synthetic worker only");
  return new Pool({ connectionString: url.href, max: 2 });
}

// Caller owns the transaction. A receipt simulates delivery without contacting anyone.
export async function deliver(client: PoolClient, tenant: string) {
  await client.query("SELECT set_config('mc.tenant',$1,true)", [tenant]);
  const result = await client.query(
    `
    WITH batch AS (
      SELECT id, "tenantId", status FROM "OutboxEvent"
      WHERE "tenantId"=$1 AND "consumedAt" IS NULL
      ORDER BY "createdAt",id LIMIT 50 FOR UPDATE SKIP LOCKED
    ), receipts AS (
      INSERT INTO "EventReceipt" ("eventId","tenantId",status)
      SELECT id,"tenantId",status FROM batch
      ON CONFLICT ("eventId") DO NOTHING
    )
    UPDATE "OutboxEvent" e SET "consumedAt"=CURRENT_TIMESTAMP
    FROM batch b WHERE e.id=b.id AND e."tenantId"=$1
  `,
    [tenant],
  );
  return result.rowCount;
}

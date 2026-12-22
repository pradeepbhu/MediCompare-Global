import { setTimeout as wait } from "node:timers/promises";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { writeFile } from "node:fs/promises";
import { deliver, localPool } from "./worker.ts";
import { deliveryQueue } from "./dispatch.ts";

const pool = localPool();
const redisFile = "../../.local/services/redis.env";
let lastHeartbeat = 0;
let running = true;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    running = false;
  });
pool.on("error", () => console.error('{"event":"worker.connection_failed"}'));

async function processTenant(id: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      'SELECT id FROM "Organization" WHERE id=$1',
      [id],
    );
    if (!result.rowCount) throw Error("Unknown tenant");
    await deliver(client, id);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const queue = existsSync(redisFile)
  ? await deliveryQueue(
      parseEnv(readFileSync(redisFile, "utf8")).REDIS_URL ?? "",
      processTenant,
    )
  : null;
console.log(
  JSON.stringify({
    event: "worker.started",
    delivery: queue ? "bullmq" : "direct",
  }),
);
while (running) {
  try {
    const tenants = await pool.query<{ id: string }>(
      'SELECT id FROM "Organization" ORDER BY id',
    );
    for (const { id } of tenants.rows) {
      if (!running) break;
      if (queue) await queue.send(id);
      else await processTenant(id);
    }
    if (Date.now() - lastHeartbeat >= 5000) {
      await writeFile("../../.local/worker.heartbeat", String(process.pid), {
        mode: 0o600,
      });
      lastHeartbeat = Date.now();
    }
  } catch {
    console.error('{"event":"worker.batch_failed"}');
    await wait(3000);
  }
  await wait(1500);
}
await queue?.close();
await pool.end();

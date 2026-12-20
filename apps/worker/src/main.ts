import { setTimeout as wait } from "node:timers/promises";
import { deliver, localPool } from "./worker.ts";

const pool = localPool();
let running = true;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    running = false;
  });
pool.on("error", () => console.error('{"event":"worker.connection_failed"}'));
while (running) {
  try {
    const tenants = await pool.query<{ id: string }>(
      'SELECT id FROM "Organization" ORDER BY id',
    );
    for (const { id } of tenants.rows) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await deliver(client, id);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
  } catch {
    console.error('{"event":"worker.batch_failed"}');
    await wait(3000);
  }
  await wait(1000);
}
await pool.end();

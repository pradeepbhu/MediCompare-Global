import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync, existsSync } from "node:fs";
import { queueConnection, deliveryQueue } from "./dispatch.ts";
const file = "../../.local/services/redis.env";
test("queue transport rejects non-local and unauthenticated endpoints", () => {
  assert.throws(() => queueConnection("redis://127.0.0.1:6379"));
  assert.throws(() =>
    queueConnection(
      "redis://default:" + "a".repeat(64) + "@example.invalid:6379",
    ),
  );
});
test(
  "BullMQ retries transient delivery only for the designated tenant",
  { skip: !existsSync(file), timeout: 15000 },
  async () => {
    const seen: string[] = [];
    const id = randomUUID();
    const dispatcher = await deliveryQueue(
      parseEnv(readFileSync(file, "utf8")).REDIS_URL ?? "",
      async (tenant) => {
        seen.push(tenant);
        if (seen.length === 1) throw Error("synthetic failure");
      },
      "mc-test-" + randomUUID(),
    );
    try {
      await dispatcher.send(id);
      assert.deepEqual(seen, [id, id]);
    } finally {
      await dispatcher.close();
    }
  },
);

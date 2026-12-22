import { Queue, QueueEvents, Worker } from "bullmq";
import { randomUUID } from "node:crypto";

export function queueConnection(redisUrl: string) {
  const url = new URL(redisUrl);
  if (
    url.protocol !== "redis:" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "6379" ||
    url.username !== "default" ||
    !/^[a-f0-9]{64}$/.test(url.password) ||
    url.search ||
    url.pathname ||
    url.hash
  )
    throw Error("Expected private loopback Redis");
  return {
    host: "127.0.0.1",
    port: 6379,
    username: "default",
    password: url.password,
  };
}

export async function deliveryQueue(
  redisUrl: string,
  run: (tenant: string) => Promise<void>,
  name = "medicompare-outbox",
) {
  const connection = queueConnection(redisUrl);
  const queue = new Queue(name, { connection });
  const events = new QueueEvents(name, { connection });
  const worker = new Worker(
    name,
    async (job) => {
      const tenant: unknown = job.data?.tenant;
      if (
        job.name !== "deliver" ||
        typeof tenant !== "string" ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(tenant)
      )
        throw Error("Invalid delivery job");
      try {
        await run(tenant);
      } catch {
        throw Error("Delivery transaction failed");
      }
    },
    { connection, concurrency: 2 },
  );
  const report = () => console.error('{"event":"worker.queue_error"}');
  queue.on("error", report);
  events.on("error", report);
  worker.on("error", report);
  await events.waitUntilReady();
  return {
    async send(tenant: string) {
      const job = await queue.add(
        "deliver",
        { tenant },
        {
          jobId: randomUUID(),
          attempts: 3,
          backoff: { type: "exponential", delay: 250 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
      await job.waitUntilFinished(events, 10000);
    },
    async close() {
      await worker.close();
      await events.close();
      await queue.close();
    },
  };
}

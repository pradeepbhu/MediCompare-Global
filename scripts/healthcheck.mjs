import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
const compose = process.argv.includes("--compose");
const targets = [
  [
    "API and PostgreSQL",
    4000,
    "/v1/health",
    async (r) => (await r.json()).ok === true,
  ],
  [
    "Marketplace",
    3000,
    "/",
    async (r) => (await r.text()).includes("MediCompare"),
  ],
  [
    "Provider ERP",
    3001,
    "/",
    async (r) => (await r.text()).includes("MediCompare"),
  ],
  [
    "Catalog proxy",
    3000,
    "/v1/catalog",
    async (r) => Array.isArray((await r.json()).offers),
  ],
];
if (process.argv.includes("--mobile"))
  for (const port of [8081, 8082])
    targets.push([
      "Metro",
      port,
      "/status",
      async (r) => (await r.text()).includes("packager-status:running"),
    ]);
let failed = false;
await Promise.all(
  targets.map(async ([name, port, path, check]) => {
    const url = "http://127.0.0.1:" + (compose ? port + 10000 : port) + path;
    try {
      const result = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      if (!result.ok || !(await check(result))) throw Error();
      console.log("OK", name, url);
    } catch {
      console.error("Unavailable", name, url);
      failed = true;
    }
  }),
);
if (compose) {
  const result = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      ".local/container.env",
      "-f",
      "docker-compose.yml",
      "ps",
      "--all",
      "--format",
      "json",
    ],
    { encoding: "utf8", timeout: 20000 },
  );
  try {
    if (result.status !== 0) throw Error();
    const output = result.stdout.trim();
    const rows = output.startsWith("[")
      ? JSON.parse(output)
      : output.split("\n").map((line) => JSON.parse(line));
    const services = new Set([
      "api",
      "worker",
      "gateway",
      "erp",
      "marketplace",
      "redis",
      "postgres",
      "minio",
      "bootstrap",
    ]);
    const ports = new Set([13000, 13001, 14000]);
    for (const row of rows) {
      if (!services.delete(row.Service)) throw Error();
      const ok =
        row.Service === "bootstrap"
          ? row.State === "exited" && row.ExitCode === 0
          : row.State === "running" && row.Health === "healthy";
      if (!ok) throw Error();
      for (const entry of row.Publishers ?? []) {
        if (!entry.PublishedPort) continue;
        if (
          row.Service !== "gateway" ||
          entry.URL !== "127.0.0.1" ||
          !ports.delete(entry.PublishedPort)
        )
          throw Error();
      }
    }
    if (services.size || ports.size) throw Error();
    console.log("OK Compose services, bootstrap and loopback bindings");
  } catch {
    console.error("Check Compose context, service health and gateway bindings");
    failed = true;
  }
} else
  try {
    const file = ".local/worker.heartbeat";
    const pid = Number(readFileSync(file, "utf8"));
    if (
      !Number.isInteger(pid) ||
      pid < 2 ||
      Date.now() - statSync(file).mtimeMs > 15000
    )
      throw Error();
    process.kill(pid, 0);
    console.log("OK local delivery worker");
  } catch {
    console.error("Missing or stale worker heartbeat");
    failed = true;
  }
if (process.argv.includes("--infra")) {
  const check = spawnSync(process.execPath, ["scripts/services.mjs", "check"], {
    stdio: "inherit",
    timeout: 20000,
  });
  if (check.status !== 0) failed = true;
}
if (failed) process.exitCode = 1;

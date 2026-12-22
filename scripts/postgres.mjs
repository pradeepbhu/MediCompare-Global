import EmbeddedPostgres from "embedded-postgres";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

const action = process.argv[2];
const directory = resolve(".local/postgres");
mkdirSync(".local", { recursive: true, mode: 0o700 });
const env = "apps/api/.env";
const adminFile = ".local/admin";
if (existsSync(directory) && (!existsSync(adminFile) || !existsSync(env)))
  throw Error(
    "Existing database directory is missing credentials. Restore them before startup.",
  );
if (!existsSync(env) && action === "start") {
  const secret = randomBytes(32).toString("hex");
  writeFileSync(
    env,
    `DATABASE_URL=postgresql://mc_app:${secret}@127.0.0.1:55432/medicompare_demo\nDEMO_MODE=true\n`,
    { flag: "wx", mode: 0o600 },
  );
}
const appPassword = readFileSync(env, "utf8").match(
  /^DATABASE_URL=postgresql:\/\/mc_app:([a-f0-9]{64})@127\.0\.0\.1:55432\/medicompare_demo$/m,
)?.[1];
if (!appPassword)
  throw Error(
    "Expected generated local database configuration. Existing .env preserved.",
  );

if (!existsSync(adminFile))
  writeFileSync(adminFile, randomBytes(32).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
const password = readFileSync(adminFile, "utf8");
const pg = new EmbeddedPostgres({
  databaseDir: directory,
  user: "postgres",
  password,
  port: 55432,
  persistent: true,
  autoRehydrateSymlinks: true,
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1", "-k", resolve(".local")],
});
async function ready() {
  const client = pg.getPgClient("medicompare_demo");
  try {
    await client.connect();
    return (
      (await client.query("show data_directory")).rows[0].data_directory ===
      directory
    );
  } catch {
    return false;
  } finally {
    await client.end();
  }
}
if (action === "serve") {
  if (!existsSync(directory + "/PG_VERSION")) await pg.initialise();
  await pg.start();
  const client = pg.getPgClient();
  await client.connect();
  if (
    !(await client.query("SELECT 1 FROM pg_roles WHERE rolname='mc_app'"))
      .rowCount
  )
    await client.query(
      `CREATE ROLE mc_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${appPassword}'`,
    );
  if (
    !(
      await client.query(
        "SELECT 1 FROM pg_database WHERE datname='medicompare_demo'",
      )
    ).rowCount
  )
    await client.query("CREATE DATABASE medicompare_demo OWNER mc_app");
  await client.end();
} else if (action === "start") {
  if (!(await ready())) {
    const { openSync } = await import("node:fs");
    const log = openSync(".local/postgres.log", "a", 0o600);
    const child = spawn(process.execPath, [process.argv[1], "serve"], {
      detached: true,
      stdio: ["ignore", log, log],
    });
    child.unref();
    for (let n = 0; n < 100 && !(await ready()); n++) await wait(200);
    if (!(await ready()))
      throw Error("Database failed to start. Check .local/postgres.log");
  }
  console.log("Local synthetic database ready on 127.0.0.1:55432");
} else if (action === "reset") {
  if (process.env.RESET_LOCAL_DEMO !== "yes" || !(await ready()))
    throw Error(
      "Start the local database and set RESET_LOCAL_DEMO=yes to replace only the synthetic demo",
    );
  const client = pg.getPgClient();
  await client.connect();
  try {
    await client.query("DROP DATABASE medicompare_demo");
    await client.query("CREATE DATABASE medicompare_demo OWNER mc_app");
  } finally {
    await client.end();
  }
} else if (action === "stop") {
  if (await ready()) {
    const pid = Number(
      readFileSync(directory + "/postmaster.pid", "utf8").split("\n")[0],
    );
    if (pid > 1) process.kill(pid, "SIGINT");
    for (let n = 0; n < 100 && existsSync(directory + "/postmaster.pid"); n++)
      await wait(100);
    if (existsSync(directory + "/postmaster.pid"))
      throw Error("PostgreSQL shutdown still pending");
  }
} else throw Error("Expected start or stop");

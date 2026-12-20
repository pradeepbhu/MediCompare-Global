import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  statSync,
} from "node:fs";
import { resolve } from "node:path";

if (process.env.NODE_ENV === "production")
  throw Error("Local development only");
const compose = process.argv[2] === "--compose";
mkdirSync(".local", { mode: 0o700, recursive: true });
const password = compose
  ? process.env.PG_ADMIN_PASSWORD
  : readFileSync(".local/admin", "utf8");
if (!password) throw Error("Local administrator credential required");
const cluster = new EmbeddedPostgres({
  password,
  user: "postgres",
  port: 55432,
});
const client = cluster.getPgClient("medicompare_demo", "127.0.0.1");
await client.connect();
try {
  const {
    rows: [info],
  } = await client.query(
    "SELECT current_setting('data_directory') AS dir, pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=current_database()",
  );
  if (
    info.owner !== "mc_app" ||
    info.dir !==
      (compose ? "/var/lib/postgresql/data" : resolve(".local/postgres"))
  )
    throw Error("Unexpected local cluster");
  await client.query("BEGIN");
  for (const service of ["api", "worker"]) {
    const role = "mc_" + service;
    const file = ".local/" + service + ".env";
    const prefix =
      service.toUpperCase() + "_DATABASE_URL=postgresql://" + role + ":";
    const suffix = "@127.0.0.1:55432/medicompare_demo\nDEMO_MODE=true\n";
    if (!existsSync(file))
      writeFileSync(file, prefix + randomBytes(32).toString("hex") + suffix, {
        mode: 0o600,
        flag: "wx",
      });
    const raw = readFileSync(file, "utf8");
    const secret = raw.slice(prefix.length, -suffix.length);
    if (
      raw !== prefix + secret + suffix ||
      !/^[a-f0-9]{64}$/.test(secret) ||
      statSync(file).mode & 0o077
    )
      throw Error("Expected private generated runtime environment");
    const {
      rows: [existing],
    } = await client.query(
      "SELECT oid,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication FROM pg_roles WHERE rolname=$1",
      [role],
    );
    if (!existing)
      await client.query(
        "CREATE ROLE " + role + " LOGIN NOSUPERUSER NOBYPASSRLS",
      );
    else if (
      existing.rolsuper ||
      existing.rolbypassrls ||
      existing.rolcreatedb ||
      existing.rolcreaterole ||
      existing.rolreplication ||
      (
        await client.query("SELECT 1 FROM pg_auth_members WHERE member=$1", [
          existing.oid,
        ])
      ).rowCount
    )
      throw Error("Unexpected privileged runtime role");
    await client.query("ALTER ROLE " + role + " PASSWORD '" + secret + "'");
  }
  await client.query(readFileSync("infra/runtime-grants.sql", "utf8"));
  await client.query("COMMIT");
  console.log("Local API and delivery role grants applied");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

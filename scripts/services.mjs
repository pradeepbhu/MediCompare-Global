import { spawn, spawnSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { binaries, install } from "./services-install.mjs";

const root = fileURLToPath(new URL("../.local/services", import.meta.url));
const action = process.argv[2];
const bin = binaries(root);
const host = "127.0.0.1";
const bucket = "medicompare-private";
const endpoint = `http://${host}:9000`;
const env = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: root };
const token = (bytes = 32) => randomBytes(bytes).toString("hex");

function credentials(name, generate) {
  const file = join(root, name + ".env");
  if (!existsSync(file) && action === "up")
    writeFileSync(file, generate(), { flag: "wx", mode: 0o600 });
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077)
    throw Error(`Missing or exposed ${name}.env, expected owner-only access`);
  return parseEnv(readFileSync(file, "utf8"));
}

// No credentials on the command line, inherited login environment or HTTP redirects.
function redisPing(password) {
  const result = spawnSync(
    bin.cli,
    ["-h", host, "-p", "6379", "--raw", "PING"],
    {
      env: password ? { ...env, REDISCLI_AUTH: password } : env,
      encoding: "utf8",
      timeout: 2000,
    },
  );
  return result.stdout?.trim();
}
function s3(method, path, auth) {
  const result = spawnSync(
    "/usr/bin/curl",
    [
      "-q",
      "--noproxy",
      "*",
      "--silent",
      "--max-time",
      "3",
      "--output",
      "/dev/null",
      "--write-out",
      "%{http_code}",
      "-X",
      method,
      ...(auth
        ? [
            "--aws-sigv4",
            "aws:amz:us-east-1:s3",
            "--config",
            "-",
            "--header",
            "x-amz-content-sha256: " +
              createHash("sha256").update("").digest("hex"),
          ]
        : []),
      endpoint + path,
    ],
    {
      env,
      encoding: "utf8",
      input: auth
        ? `user = "${auth.S3_ACCESS_KEY}:${auth.S3_SECRET_KEY}"\n`
        : "",
    },
  );
  return Number(result.stdout);
}

function processInfo(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) throw Error("Invalid PID file");
  return spawnSync("/bin/ps", ["-p", String(pid), "-o", "uid=,lstart="], {
    env,
    encoding: "utf8",
  }).stdout?.trim();
}
function files(pid, ...args) {
  return (
    spawnSync(
      "/usr/sbin/lsof",
      ["-nP", "-a", "-p", String(pid), "-Fn", ...args],
      { env, encoding: "utf8" },
    ).stdout?.split("\n") ?? []
  );
}
function owned(name) {
  const file = join(root, name + ".json");
  if (!existsSync(file)) return;
  const { pid, started } = JSON.parse(readFileSync(file, "utf8"));
  const current = processInfo(pid);
  if (!current) return;
  if (current !== started || !files(pid, "-d", "txt").includes("n" + bin[name]))
    throw Error(`Unverified ${name} PID. No signal sent.`);
  return pid;
}
function listening(pid, port) {
  const listeners = files(pid, "-iTCP", "-sTCP:LISTEN").filter((line) =>
    line.startsWith("n"),
  );
  return (
    listeners.includes(`n${host}:${port}`) &&
    listeners.every(
      (addr) => addr === `n${host}:${port}` || addr === `n[::1]:${port}`,
    )
  );
}

async function stop(name) {
  const pid = owned(name);
  if (!pid) return;
  process.kill(pid, "SIGTERM");
  for (let n = 0; n < 100; n++) {
    if (!processInfo(pid)) {
      unlinkSync(join(root, name + ".json"));
      return;
    }
    await wait(100);
  }
  throw Error(`${name} still shutting down`);
}

async function ensure(name, port, args, settings, probe) {
  let pid = owned(name);
  if (!pid && action === "up") {
    const dir = join(root, name + "-data");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fd = openSync(join(root, name + ".log"), "a", 0o600);
    const child = spawn(bin[name], args, {
      detached: true,
      stdio: ["ignore", fd, fd],
      cwd: dir,
      env: { ...env, ...settings },
    });
    closeSync(fd);
    await new Promise((resolve, reject) =>
      child.once("spawn", resolve).once("error", reject),
    );
    child.unref();
    pid = child.pid;
    const started = processInfo(pid);
    if (!started) throw Error(`${name} exited on startup`);
    writeFileSync(
      join(root, name + ".json"),
      JSON.stringify({ pid, started }),
      { mode: 0o600 },
    );
    for (let n = 0; n < 100 && child.exitCode === null; n++) {
      if (
        listening(pid, port) &&
        (name !== "minio" || s3("GET", "/minio/health/ready") === 200)
      )
        break;
      await wait(100);
    }
  }
  if (!pid || owned(name) !== pid || !listening(pid, port) || !probe())
    throw Error(
      `${name} unavailable or access checks failed on ${host}:${port}. Inspect .local/services/${name}.log privately.`,
    );
  console.log(
    `OK ${name} on ${host}:${port}, authenticated access verified and anonymous access denied`,
  );
}

async function run() {
  if (action === "down") {
    await stop("minio");
    await stop("redis");
    console.log("Local managed services stopped. Data retained.");
    return;
  }
  if (action === "up") install(root);
  const redis = credentials("redis", () => {
    const password = token();
    return `REDIS_URL=redis://default:${password}@${host}:6379\nREDIS_PASSWORD=${password}\n`;
  });
  const storage = credentials(
    "storage",
    () =>
      `S3_ENDPOINT=${endpoint}\nS3_REGION=us-east-1\nS3_BUCKET=${bucket}\nS3_ACCESS_KEY=${token(10)}\nS3_SECRET_KEY=${token()}\n`,
  );
  if (
    !/^[a-f0-9]{64}$/.test(redis.REDIS_PASSWORD) ||
    redis.REDIS_URL !==
      `redis://default:${redis.REDIS_PASSWORD}@${host}:6379` ||
    !/^[a-f0-9]{20}$/.test(storage.S3_ACCESS_KEY) ||
    !/^[a-f0-9]{64}$/.test(storage.S3_SECRET_KEY) ||
    storage.S3_BUCKET !== bucket ||
    storage.S3_ENDPOINT !== endpoint ||
    storage.S3_REGION !== "us-east-1"
  )
    throw Error(
      "Expected generated loopback service credentials. Files preserved.",
    );
  const config = join(root, "redis.conf");
  if (action === "up" && !owned("redis"))
    writeFileSync(
      config,
      `bind ${host}\nport 6379\nprotected-mode yes\nappendonly yes\nmaxmemory-policy noeviction\nuser default on #${createHash("sha256").update(redis.REDIS_PASSWORD).digest("hex")} ~* &* +@all\n`,
      { mode: 0o600 },
    );
  await ensure(
    "redis",
    6379,
    [config],
    {},
    () =>
      redisPing()?.startsWith("NOAUTH") &&
      redisPing(redis.REDIS_PASSWORD) === "PONG",
  );
  await ensure(
    "minio",
    9000,
    ["server", "--quiet", "--address", host + ":9000", "."],
    {
      MINIO_BROWSER: "off",
      MINIO_UPDATE: "off",
      MINIO_CALLHOME_ENABLE: "off",
      MINIO_ROOT_USER: storage.S3_ACCESS_KEY,
      MINIO_ROOT_PASSWORD: storage.S3_SECRET_KEY,
    },
    () => {
      const path = "/" + bucket;
      if (s3("GET", "/minio/health/ready") !== 200) return false;
      if (
        action === "up" &&
        s3("GET", path, storage) === 404 &&
        s3("PUT", path, storage) !== 200
      )
        return false;
      return (
        s3("GET", path, storage) === 200 &&
        s3("GET", path + "?policy", storage) === 404 &&
        s3("GET", path) === 403
      );
    },
  );
}

if (!["up", "down", "check"].includes(action))
  throw Error("Expected up, down or check");
if (
  process.platform !== "darwin" ||
  process.arch !== "arm64" ||
  process.getuid() === 0
)
  throw Error(
    "Local service runner requires an unprivileged Apple Silicon Mac account",
  );
process.umask(0o077);
mkdirSync(root, { recursive: true, mode: 0o700 });
const directory = lstatSync(root);
if (
  !directory.isDirectory() ||
  directory.uid !== process.getuid() ||
  directory.mode & 0o077
)
  throw Error("Expected a private .local/services directory");
const lock = join(root, "command.lock");
writeFileSync(lock, String(process.pid), { flag: "wx" });
try {
  await run();
} finally {
  unlinkSync(lock);
}

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

const redis = "redis-7.4.12";
const minio = "2025-10-15T17-29-55Z";
const bottle =
  "f399aa93691336acf3ef6f79c08f97f2d43784ecf14d1f535c77bd3813082ee1";
const source =
  "56588ee1648539556f2b6cf4e873e3734afbbe40fa952fec2fcd6b6d7dae2924";

export function binaries(root) {
  return {
    redis: join(root, redis, "src/redis-server"),
    cli: join(root, redis, "src/redis-cli"),
    minio: join(root, "minio", minio, "bin/minio"),
  };
}

function extract(dir, url, digest, extra = []) {
  const file = join(dir, "download.tar.gz");
  execFileSync(
    "/usr/bin/curl",
    [
      "-q",
      "--fail",
      "--silent",
      "--show-error",
      "--location",
      "--proto",
      "=https",
      "--max-time",
      "180",
      "--retry",
      "2",
      ...extra,
      "-o",
      file,
      url,
    ],
    { stdio: "inherit" },
  );
  if (createHash("sha256").update(readFileSync(file)).digest("hex") !== digest)
    throw Error("Service archive failed SHA-256 verification");
  execFileSync("/usr/bin/tar", ["-xzf", file, "-C", dir]);
}

export function install(root) {
  const paths = binaries(root);
  const dir = mkdtempSync(join(root, "build-"));
  try {
    if (!existsSync(paths.redis) || !existsSync(paths.cli)) {
      console.log("Building pinned Redis from verified source");
      extract(
        dir,
        `https://download.redis.io/releases/${redis}.tar.gz`,
        source,
      );
      execFileSync("/usr/bin/make", ["-j4", "redis-server", "redis-cli"], {
        cwd: join(dir, redis),
        stdio: "inherit",
      });
      renameSync(join(dir, redis), join(root, redis));
    }
    if (!existsSync(paths.minio)) {
      console.log(
        "Installing pinned MinIO sandbox from verified Homebrew bottle",
      );
      // Public, anonymous GHCR download. No registry login or GitHub credentials.
      extract(
        dir,
        `https://ghcr.io/v2/homebrew/core/minio/blobs/sha256:${bottle}`,
        bottle,
        ["--header", "Authorization: Bearer QQ=="],
      );
      mkdirSync(join(root, "minio"), { recursive: true });
      renameSync(join(dir, "minio", minio), join(root, "minio", minio));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

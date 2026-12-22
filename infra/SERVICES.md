# Local Redis and private storage

Use this Docker alternative on an Apple Silicon Mac with an ordinary user account, Node 24 or 26, Apple command line tools and the system curl with AWS Signature V4 support. Use only synthetic data. The initial install downloads two archives over HTTPS. All service endpoints are on loopback. Stop conflicting Compose services before startup. The runner never stops unrelated processes.

```sh
node scripts/services.mjs up
node scripts/services.mjs check
node --test scripts/services.test.mjs
node scripts/services.mjs down
```

Run commands from the workspace root, one at a time. Leave the services up while using their clients. Repeat `up` to reuse existing services or restart after shutdown. The installer extracts and builds inside the ignored, owner-only `.local/services/` directory. No global install, login, sudo or Docker daemon is required. Generated credentials stay in separate mode 0600 files. Do not print them, add them to source control or load them in mobile or web clients.

| Service                            | Local endpoint        | Private server configuration                                                                                                                                          |
| ---------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Redis 7.4.12                       | 127.0.0.1 port 6379   | `.local/services/redis.env` contains REDIS_URL and REDIS_PASSWORD. Append-only persistence and noeviction are enabled.                                                |
| MinIO RELEASE.2025-10-15T17-29-55Z | http://127.0.0.1:9000 | `.local/services/storage.env` contains S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY. Use path-style access to medicompare-private in us-east-1. |

The installer pins SHA-256 digests from the [Redis release hashes](https://github.com/redis/redis-hashes) and the [Homebrew MinIO formula](https://formulae.brew.sh/api/formula/minio.json) for the arm64 Tahoe bottle. Redis builds from the official source archive. The [MinIO download server](https://dl.min.io/server/minio/release/darwin-arm64/minio) returned HTTP 410 and reported that open-source MinIO was archived. The Homebrew build is a local compatibility fixture with no upstream maintenance assurance. The browser console, update checks and call-home configuration are off. MinIO may also listen on IPv6 loopback at the same port. Both services use local administrative credentials and plaintext loopback transport. Keep them isolated and replace the archived server before any production use. Application storage grants, document quarantine, scanning, retention, signed links and backup verification are separate work.

## Verification and recovery

- `check` verifies the recorded process start time, user and executable path, then inspects all TCP listeners. It requires authenticated Redis PONG and anonymous NOAUTH, a ready MinIO server, a successful signed bucket list, no bucket policy and anonymous HTTP 403. It does not create a bucket. Only `up` creates the bucket if missing.
- `down` signals only verified managed processes. It preserves `redis-data/`, `minio-data/` and credentials. Start again with `up`. Keep the local data directories together with their original private credentials. There is no reset command.
- If startup fails, inspect `redis.log` or `minio.log` privately under `.local/services/` and check ports 6379 and 9000 with `lsof -nP -iTCP -sTCP:LISTEN`. Resolve conflicting processes using their own lifecycle tools. If a command was interrupted, inspect the PID in `command.lock` and remove only that lock once the command is confirmed to have exited. A mismatched service PID requires manual review of the matching JSON metadata and live listeners. Never signal an unverified PID or delete service data.
- The local validation included two consecutive starts, two consecutive stops, restart with the same bucket, isolated tests for foreign PID rejection and credential preservation, and a synthetic signed object write and read. Anonymous access to that object returned HTTP 403. The local probe remains under `sandbox-probes/hello.txt`.

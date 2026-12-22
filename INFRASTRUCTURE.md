# Local infrastructure

| Component | Loopback port | Check |
|---|---|---|
| Marketplace | 3000 | Page and proxied catalog |
| Staff and administration | 3001 | Sign-in page |
| API | 4000 | GET /v1/health performs a PostgreSQL query |
| PostgreSQL | 55432 | Prisma migration status and role tests |
| Redis | 6379 | Authenticated PONG, anonymous NOAUTH |
| S3-compatible storage | 9000 | Signed bucket listing and denied public access |
| Patient and partner Metro | 8081 and 8082 | GET /status |
| Worker | No HTTP listener | Successful scan writes its PID to .local/worker.heartbeat, stale after 15 seconds |

Use [SETUP.md](SETUP.md) for lifecycle commands. The host uses the existing embedded cluster. The [local service runner](infra/SERVICES.md) builds Redis and verifies the pinned MinIO package inside a private directory. MinIO is an isolated compatibility fixture. Document upload, malware scanning, per-user object grants and retention remain unavailable.

A committed case event remains in PostgreSQL until a tenant-scoped delivery transaction records a unique receipt and marks it consumed. With local Redis configured, BullMQ sends only a tenant identifier, checks the tenant against the registry and retries failures three times in total with exponential backoff. Job history is bounded. No case descriptions or patient identifiers enter Redis. If Redis configuration is absent at startup, direct local polling is retained. A configured Redis outage must be repaired. The heartbeat does not prove external delivery.

The [container alternative](infra/CONTAINERS.md) has independent volumes, a shared private loopback namespace and host forwards on ports 13000, 13001 and 14000. Do not run its PostgreSQL against embedded data files. The local Docker context is colima-medicompare. Existing Docker-free services are sufficient for local application development.

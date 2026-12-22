# Environment inventory

Inspected the existing host on 2026-12-20. macOS 27.0.1 on arm64, 11 CPU cores, 18 GiB RAM and about 47 GiB available at inspection. Node 26.12.0, npm 11.20.0, Git 2.56.0, Homebrew and cached pnpm 10.20.0 were present. Global pnpm, Yarn, Docker, standalone Compose and psql were absent. The workspace uses pnpm exclusively. No global package installation is needed for the verified local path.

| Area | Runtime |
|---|---|
| Backend | NestJS 11.2.14, Prisma 6.19.3 and embedded PostgreSQL 17.12 |
| Web | Next.js 15.5.31, React 19.1.10, strict TypeScript and Playwright Chrome |
| Local delivery | BullMQ 5.81.6 and Redis 7.4.12 with persistence |
| Object store | MinIO 2025-10-15, checksum-verified Homebrew bottle for local testing only. Upstream archive is a maintenance risk |
| Mobile | Expo 58.1.4, React Native 0.88.2, React 19.3.0, Xcode 27.3, CocoaPods 1.17.0, Zulu JDK 17.0.20.1, Android SDK platforms 34–37 and adb 37.0.1. Use Gradle wrappers |
| Optional providers | Ollama executable present but not enabled. No hosted AI, external email, messaging, billing or payment provider enabled |

## Configuration locations

- `apps/api/.env` holds the migration/fixture connection. `.local/api.env` and `.local/worker.env` hold separate low-privilege runtime connections.
- `.local/admin` is the embedded cluster password. `.local/admin.json` contains a separate staff onboarding fixture. `.local/staff.json` contains the original local staff factors. `.local/staff.key` is required to decrypt stored TOTP secrets. Never echo or copy these files into client builds.
- `.local/services/redis.env` and `.local/services/storage.env` hold server-only credentials. The worker detects Redis configuration at startup. No patient data is sent to storage.
- `apps/*-web/next.config.mjs` defines loopback rewrites. Native API clients target 127.0.0.1 port 4000. For a developer-controlled Android emulator, use adb reverse for the API and relevant Metro port. iOS simulator uses host loopback. No LAN mode.
- `.env.example` is an inventory of examples. The local runner generates actual runtime credentials. `infra/production.env.example` documents unconfigured production inputs and must never be used as a working production profile.

## Access and identity · 2026-12-21

Docker CLI 29.10.2, Compose 5.8.1 and Docker Engine 29.5.2 run via a named Colima context. User CLI plugins link to Homebrew. The default context was preserved. Keep .local/container.env and .local/patient.json private. See [container instructions](infra/CONTAINERS.md).

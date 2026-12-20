# Development and recovery runbook

Use README.md for the embedded cluster. Docker Compose is an alternate path. Stop embedded PostgreSQL first. Supply separate random hex PG_ADMIN_PASSWORD and PG_APP_PASSWORD via a private shell environment. Run `docker compose -f infra/compose.yaml up -d --wait`. Create apps/api/.env from the example with the application password. Run the API package db:generate, db:migrate and db:seed commands with pnpm --filter @medicompare/api. Next run `node scripts/runtime-roles.mjs --compose` with PG_ADMIN_PASSWORD in the shell, then run pnpm dev. Stop with `docker compose -f infra/compose.yaml down`. The optional queue profile is reserved for future BullMQ use. Do not mix embedded lifecycle scripts with Compose. Docker was unavailable on the initial host.

## Backup and recovery

For disposable embedded data, stop applications and the database, confirm postmaster.pid is gone, and copy the complete .local/postgres directory to encrypted storage. Store corresponding local credentials separately under restricted access. Record PostgreSQL version, architecture, migration heads and checksums. Restore only into a new isolated workspace using the same PostgreSQL major version and architecture. Verify checksums before startup. Start the cluster, run Prisma migrate status, check catalog counts and rerun isolation tests. Never overwrite the original database. In a failed migration, stop writers, preserve logs, restore into isolation and validate a forward fix before cutover.

For managed environments require encrypted base backups, continuous WAL archival, key recovery, least-privilege restores and scheduled drills. Proposed objectives are 15 minutes of data loss and four hours to recover. These targets are unverified.

## Release boundary

CI runs regression only. No deployment or public network exposure is authorized. Production startup is blocked for the demo API. Before any pilot require real identity, independently managed runtime credentials, protected secrets, TLS, private network, signed immutable images, separate staging credentials, validated migrations, redacted alerts, incident owner and rollback rehearsal. Monitor health, latency, error rate, authorization failures, database saturation and oldest unconsumed event. Require clinical, jurisdictional, privacy, security and operational sign-offs.

## Repeat the local copy drill

With no application processes running, execute `pnpm db:stop`, then `pnpm db:drill`, then `pnpm db:start`. The drill rejects an active source cluster. It reads the stopped local synthetic cluster, checks the copied files, boots the temporary copy on 127.0.0.1 port 55433, checks seed counts and tests empty-scope access under mc_app. It removes its own temporary copy after shutdown. It does not create a durable backup. This is a local physical-copy drill only. Remote backup recovery and target recovery times remain unverified.

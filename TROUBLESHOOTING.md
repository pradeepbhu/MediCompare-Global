# Local recovery notes

- **Unavailable app** — Check `pnpm healthcheck` and `lsof -nP -iTCP -sTCP:LISTEN`. Start only missing services. Never kill an unknown port owner.
- **Missing package manager** — Use `npx --offline pnpm@10.20.0` with a populated cache. Uncached new dependencies require registry access. Keep the frozen lockfile on fresh checkouts.
- **Migration or role mismatch** — Run `pnpm infra:check`. For the embedded cluster use `pnpm setup:local` to apply pending migrations. Check file ownership and database identity before running `pnpm db:roles`. Do not recreate the database or rerun the fixture seed to repair login.
- **Login refused** — Generate the next synthetic code from a private terminal. Codes are single use. Throttling is process-local. Never paste local factors in tickets. The team administrator has no case queue. A reviewer only handles branding.
- **No invitation** — Verify that the recipient is a provisioned coordinator outside the inviting organization. Pending duplicates and already existing memberships are rejected. A recipient must accept within 24 hours and explicitly switch organizations. Accepted invitations cannot be withdrawn as pending invitations.
- **Queue heartbeat stale** — Verify Redis credentials and service availability with `node scripts/services.mjs check`. Restart the development worker after starting infrastructure. Review only redacted event names. The database is the authoritative delivery record.
- **Storage or Redis bind failure** — See [service recovery](infra/SERVICES.md). Preserve private environment files and volumes. The MinIO console is intentionally disabled.
- **Mobile** — Confirm each Metro status endpoint, API connectivity and the installed development client. A Hermes export does not prove the platform application built. Use the platform wrapper and inspect missing dependencies or licenses without accepting terms automatically.
- **Compose unavailable** — Use the verified native host setup. Never use volume deletion or database reset to troubleshoot.

## December recovery

If Docker is available but the compose subcommand is missing, check the Homebrew docker-compose plugin under the user CLI plugin directory. Use the named context documented in infra/CONTAINERS.md. Wait for service health before running pnpm healthcheck:compose. The bootstrap job must exit with zero. Registry pulls for the original MinIO image failed, so the local build uses the pinned Alpine package. Preserve the data and credentials across rebuilds.

The iOS 27.1 runtime installed here supports a different device family. Check supportedDeviceTypes in xcrun simctl list runtimes -j before creating a QA device. Use the direct launch in TESTING.md if the simulator displays a URL confirmation. Metro reported manifest asset resolution warnings during offline launches. The observed app screens rendered, but this does not verify every icon or font.

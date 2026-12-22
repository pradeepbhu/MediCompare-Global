# Local container environment

This Compose project is an alternate synthetic development environment. It uses a separate database, Redis, MinIO, API, delivery worker and both web applications. It requires a running Docker engine with a recent Docker Compose plugin. The Dockerfile builds the desktop applications with Node 24 and workspace pnpm 10.20.0 from the frozen lockfile. The native mobile apps remain host development projects.

## Local engine

This Mac uses the named Colima VM below. Verify the current context before using Compose. The exported setting affects the current shell. Do not mix the two databases or their credentials.

```sh
colima list
# Only when the named VM is stopped or absent
colima start medicompare --activate=false --mount none --cpu 3 --memory 5 --disk 20
export DOCKER_CONTEXT=colima-medicompare
docker version
docker compose version
```

The PostgreSQL image includes the initialization script, so the VM needs no host bind mounts. The application image excludes native sources and caches the workspace install separately from application code. MinIO runs as UID 10001 from the Alpine 3.23 package repository. Treat this archived project as a local sandbox only. See PROGRESS.md for verified checks.

## Generate private container credentials

From the repository root, create a dedicated ignored environment file. Keep this file with the container data so subsequent starts use the same credentials. The existing host API environment is independent.

```sh
(
  set -euC
  umask 077
  mkdir -p .local
  if [ ! -e .local/container.env ]; then
    container_admin_secret=$(openssl rand -hex 32)
    container_migration_secret=$(openssl rand -hex 32)
    container_storage_secret=$(openssl rand -hex 32)
    container_redis_secret=$(openssl rand -hex 32)
    printf '%s\n' \
      "CONTAINER_PG_ADMIN_PASSWORD=$container_admin_secret" \
      "CONTAINER_PG_APP_PASSWORD=$container_migration_secret" \
      "CONTAINER_REDIS_PASSWORD=$container_redis_secret" \
      "CONTAINER_MINIO_PASSWORD=$container_storage_secret" \
      > .local/container.env
  fi
)
```

PostgreSQL initializes the `mc_app` migration owner using the existing `infra/init.sql`. The bootstrap container then deploys migrations, seeds synthetic data once per bootstrap volume, provisions the synthetic team administrator and individual patient and runs the existing database role provisioning script. The API and worker receive their own restricted database roles. Their generated runtime files and the staff key live in separate named volumes. The seed account factors remain in the private bootstrap volume.

## Start and verify

```sh
docker compose --env-file .local/container.env -f docker-compose.yml config --quiet
docker compose --env-file .local/container.env -f docker-compose.yml pull gateway redis
docker compose --env-file .local/container.env -f docker-compose.yml build postgres minio api
docker compose --env-file .local/container.env -f docker-compose.yml up -d --no-build --pull never --wait --wait-timeout 180
docker compose --env-file .local/container.env -f docker-compose.yml ps -a
pnpm healthcheck:compose
```

The bootstrap service should exit successfully after migration and seeding. Wait for the gateway, PostgreSQL, Redis, MinIO, API, worker and two web services to become healthy. The worker's health check requires a recent heartbeat from its delivery process. Web health checks probe both the rendered root and the API rewrite.

| Service | Host URL |
| --- | --- |
| Marketplace | http://127.0.0.1:13000 |
| Provider ERP | http://127.0.0.1:13001 |
| API health | http://127.0.0.1:14000/v1/health |

```sh
curl --fail http://127.0.0.1:14000/v1/health
curl --fail http://127.0.0.1:13000/v1/health
curl --fail http://127.0.0.1:13001/v1/health
curl --fail --output /dev/null http://127.0.0.1:13000/
curl --fail --output /dev/null http://127.0.0.1:13001/
```

The containers share a network namespace to preserve the existing app bindings and guards. PostgreSQL uses port 55432, Redis 6379, MinIO 9000/9001, API 4000 and web apps 3000/3001 inside that namespace. Only the three application forwards are published to host loopback on alternate ports. The existing embedded PostgreSQL and host applications can coexist. Redis and MinIO health checks verify their local service endpoints, and the worker uses BullMQ. Private document handling remains pending. Keep this environment on a trusted local Docker host and use synthetic data exclusively.

Retrieve staff factors privately and interactively after bootstrap. The team admin account is `delhi-admin`.

```sh
docker compose --env-file .local/container.env -f docker-compose.yml run --rm --no-deps bootstrap pnpm staff:code delhi
docker compose --env-file .local/container.env -f docker-compose.yml run --rm --no-deps bootstrap pnpm staff:code delhi-admin
```

Use each current authenticator code once, following the host workflow described in [README.md](../README.md).

## Stop and troubleshoot

```sh
docker compose --env-file .local/container.env -f docker-compose.yml logs --tail=100 bootstrap api worker
docker compose --env-file .local/container.env -f docker-compose.yml down
```

Stopping with `down` preserves the named PostgreSQL, Redis, MinIO and runtime state volumes. Preserve these volumes and the private environment together. Never use `down -v` or volume removal to troubleshoot an existing environment. If bootstrap fails, inspect its logs and correct the reported problem before trying startup again. If changing application code or the container definitions, stop the project and rebuild it with the startup command.

The embedded PostgreSQL setup in [README.md](../README.md) remains available when Docker is missing. The smaller infrastructure-only definition at `infra/compose.yaml` is a separate project. These definitions are for local synthetic development. Production container configuration, independent security review and the operational launch gates remain pending.

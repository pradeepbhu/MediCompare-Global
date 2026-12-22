FROM node:24-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@10.20.0

WORKDIR /workspace
RUN mkdir -p .local /runtime/api /runtime/worker \
    && chown -R node:node /workspace /runtime \
    && chmod 700 .local /runtime/api /runtime/worker

COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/erp-web/package.json apps/erp-web/
COPY --chown=node:node apps/marketplace-web/package.json apps/marketplace-web/
COPY --chown=node:node apps/worker/package.json apps/worker/
COPY --chown=node:node packages/api-client/package.json packages/api-client/
COPY --chown=node:node packages/config/package.json packages/config/
COPY --chown=node:node packages/design-tokens/package.json packages/design-tokens/
USER node
RUN pnpm install --frozen-lockfile

COPY --chown=node:node apps/ ./apps/
COPY --chown=node:node packages/ ./packages/
COPY --chown=node:node scripts/ ./scripts/
COPY --chown=node:node infra/runtime-grants.sql ./infra/runtime-grants.sql

RUN pnpm --filter @medicompare/api db:generate \
    && pnpm exec turbo run build \
        --filter=@medicompare/api \
        --filter=@medicompare/worker \
        --filter=@medicompare/marketplace-web \
        --filter=@medicompare/erp-web

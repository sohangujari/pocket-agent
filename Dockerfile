# Pocket Agent — self-hosted image
# Build:  docker build -t pocket-agent .
# Run:    docker run -p 3000:3000 --env-file .env pocket-agent
#
# The database needs the `vector` and `pg_trgm` extensions. Use the
# pgvector/pgvector image (see docker-compose.yml) or Supabase.

FROM node:22-bookworm-slim

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# Install dependencies from the manifests only, so code changes reuse this layer.
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/cli/package.json apps/cli/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/tools/package.json packages/tools/
# --include=dev: NODE_ENV=production would otherwise skip TypeScript, and
# `next build` then tries to install it itself (slow, and it fails).
RUN npm ci --include=dev --no-audit --no-fund

COPY apps ./apps
COPY packages ./packages
COPY supabase ./supabase

RUN npm run build

EXPOSE 3000

# Migrations are idempotent; the runner records applied files.
CMD ["sh", "-c", "npm run db:migrate && npm run start"]

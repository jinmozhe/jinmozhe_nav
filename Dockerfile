ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ARG NPM_REGISTRY=https://registry.npmmirror.com
ARG DEBIAN_MIRROR_HOST=
ENV APP_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY}
RUN set -eux; \
    if [ -n "${DEBIAN_MIRROR_HOST}" ]; then \
      sed -i "s|http://deb.debian.org|http://${DEBIAN_MIRROR_HOST}|g" /etc/apt/sources.list.d/debian.sources; \
    fi; \
    apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=20 update; \
    apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=20 install -y --no-install-recommends ca-certificates python3 make g++; \
    rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable \
    && pnpm config set registry "${NPM_REGISTRY}" \
    && npm_config_nodedir=/usr/local pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
# 保留 sharp 原生二进制模块在 standalone 目录树内
RUN set -eux; \
    SHARP_PLATFORM="$(node -p "process.platform + '-' + process.arch")"; \
    SHARP_MODULES_DIR="$(node -e "const fs=require('node:fs'),path=require('node:path');let dir=path.dirname(require.resolve('sharp'));while(!fs.existsSync(path.join(dir,'package.json'))){const parent=path.dirname(dir);if(parent===dir)throw new Error('sharp package root not found');dir=parent}process.stdout.write(path.dirname(dir))")"; \
    SHARP_MODULES_RELATIVE="${SHARP_MODULES_DIR#/app/node_modules/}"; \
    SHARP_STANDALONE_MODULES="/app/.next/standalone/node_modules/${SHARP_MODULES_RELATIVE}"; \
    mkdir -p "${SHARP_STANDALONE_MODULES}/@img"; \
    rm -rf "${SHARP_STANDALONE_MODULES}/@img/sharp-${SHARP_PLATFORM}" "${SHARP_STANDALONE_MODULES}/@img/sharp-libvips-${SHARP_PLATFORM}"; \
    cp -LR "${SHARP_MODULES_DIR}/@img/sharp-${SHARP_PLATFORM}" "${SHARP_STANDALONE_MODULES}/@img/"; \
    cp -LR "${SHARP_MODULES_DIR}/@img/sharp-libvips-${SHARP_PLATFORM}" "${SHARP_STANDALONE_MODULES}/@img/"

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/drizzle ./drizzle
COPY --from=build --chown=nextjs:nodejs /app/scripts/migrate-runtime.mjs ./scripts/migrate-runtime.mjs
COPY --from=build --chown=nextjs:nodejs /app/scripts/admin-init-runtime.mjs ./scripts/admin-init-runtime.mjs
COPY --from=build --chown=nextjs:nodejs /app/scripts/backup.mjs ./scripts/backup.mjs
COPY --from=build --chown=nextjs:nodejs /app/scripts/restore.mjs ./scripts/restore.mjs
COPY --from=build --chown=nextjs:nodejs /app/scripts/cleanup-logos.mjs ./scripts/cleanup-logos.mjs
RUN node -e "const sharp = require('sharp'); console.log('sharp runtime verified:', sharp.versions.vips)" \
    && node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close(); console.log('better-sqlite3 runtime verified')" \
    && node --check scripts/migrate-runtime.mjs \
    && node --check scripts/admin-init-runtime.mjs \
    && node --check scripts/backup.mjs \
    && node --check scripts/restore.mjs \
    && node --check scripts/cleanup-logos.mjs \
    && mkdir -p /app/data/db /app/data/uploads /app/data/backups \
    && chown -R nextjs:nodejs /app/data
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]

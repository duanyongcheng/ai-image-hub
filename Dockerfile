FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY server/package.json server/package.json
COPY web/package.json web/package.json
RUN npm ci
COPY shared shared
COPY server server
COPY web web
RUN npm run build && npm prune --omit=dev
RUN rm -rf shared/src shared/tsconfig.json server/src server/test server/tsconfig.json web/src web/public web/index.html web/vite.config.ts web/tsconfig*.json package-lock.json && mkdir -p /app/data/storage && chown -R node:node /app/data

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 LOCAL_STORAGE_DIR=/app/data/storage
COPY --from=builder --chown=node:node /app /app
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server/dist/index.js"]

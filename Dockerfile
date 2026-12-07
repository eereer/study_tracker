# Stage 1: Build client & compile server TypeScript
FROM node:24-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY scripts ./scripts
COPY src ./src
COPY server ./server

RUN npm run build:client && npm run build:server

# Stage 2: Minimal production runtime (zero backend runtime dependencies)
FROM node:24-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3002
ENV HOST=0.0.0.0
ENV DB_PATH=/data/semester-os.db

RUN mkdir -p /data && chown -R node:node /app /data

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server

USER node

EXPOSE 3002

CMD ["node", "dist-server/index.js"]

# ── Build ────────────────────────────────────────────────────────────────
FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ── Runtime ──────────────────────────────────────────────────────────────
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/dist         ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/migrations   ./migrations
COPY package.json ./
USER node
EXPOSE 5050
# Migrations only ever touch the "notepad" schema and each runs once.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/index.js"]

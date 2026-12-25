# ---- Stage 1: Build Frontend & Gateway ----
FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json ./
COPY gateway/package.json gateway/package.json
COPY web/package.json web/package.json
RUN npm ci

COPY gateway gateway
COPY web web
RUN npm run build

# ---- Stage 2: Minimal Unprivileged Runtime ----
FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV CHAT_HOST=0.0.0.0
ENV CHAT_PORT=3000
ENV CHAT_STATIC_DIR=/app/gateway/public

COPY --from=builder /app/gateway/package.json /app/gateway/package.json
COPY --from=builder /app/gateway/dist /app/gateway/dist
COPY --from=builder /app/gateway/public /app/gateway/public

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.CHAT_PORT || 3000) + '/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"

CMD ["node", "/app/gateway/dist/index.js"]

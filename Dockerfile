# ---------- Étape 1 : construction de la version web de l'application ----------
FROM node:24-alpine AS web
WORKDIR /build/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
RUN npx expo export --platform web

# ---------- Étape 2 : serveur de jeu ----------
FROM node:24-alpine
# Version affichée sur /admin (remplie par scripts/maj-auto.sh : tag ou commit Git)
ARG BREMUS_VERSION=dev
ARG BREMUS_COMMIT=
ENV BREMUS_VERSION=$BREMUS_VERSION \
    BREMUS_COMMIT=$BREMUS_COMMIT \
    NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/bremus.db \
    WEB_DIR=/app/web
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY server/public ./public
COPY server/scripts ./scripts
COPY --from=web /build/mobile/dist /app/web
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.ts"]

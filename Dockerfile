# ---------- Étape 1 : construction de la version web de l'application ----------
FROM node:24-alpine AS web
WORKDIR /build/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
RUN npx expo export --platform web
# Mise à jour à distance de l'appli Android : même interface, publiée par le serveur (/api/updates).
# Si l'export échoue (ex. processeur ARM sans compilateur Hermes), le serveur marche quand même, sans mise à jour d'appli.
ARG BREMUS_APP_URL=https://bremus.online
ARG BREMUS_COMMIT=
RUN mkdir -p /build/updates && ( \
      export EXPO_PUBLIC_API_URL="$BREMUS_APP_URL" && \
      RUNTIME="$(npx expo config --type public --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(String(JSON.parse(s).runtimeVersion)))')" && \
      DEST="/build/updates/$RUNTIME/${BREMUS_COMMIT:-$(date -u +%Y%m%d%H%M%S)}" && \
      npx expo export --platform android --output-dir "$DEST" && \
      npx expo config --type public --json > "$DEST/expoConfig.json" && \
      rm -f "$DEST/offline.html" "$DEST/sw.js" "$DEST/manifest.webmanifest" \
    ) || (echo "⚠️ Export Android impossible : pas de mise à jour à distance de l'appli." && rm -rf /build/updates && mkdir -p /build/updates)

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
    WEB_DIR=/app/web \
    UPDATES_DIR=/app/updates
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY server/public ./public
COPY server/scripts ./scripts
COPY --from=web /build/mobile/dist /app/web
COPY --from=web /build/updates /app/updates
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.ts"]

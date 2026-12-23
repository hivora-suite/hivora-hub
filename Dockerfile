# Hivora Hub: one container (UI + API), linux/amd64 and linux/arm64.
# Next.js standalone server; encrypted SQLite database (SQLCipher) under /opt/hivora-hub/data,
# its root key a Docker secret (/run/secrets/master_key) or a passphrase typed at start (sealed mode).

# --- build ----------------------------------------------------------------------
# Built on the target platform: the SQLCipher module is native code.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /src
COPY package.json package-lock.json ./
# hivora-sketch (diagram editor, sibling repository): packed archive, see vendor/README.md
COPY vendor ./vendor
# No install scripts: native modules ship prebuilt binaries (and no third-party code runs here).
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY . .
# Fonts of the diagram editor, served by the hub (else fetched from an outside site)
RUN mkdir -p public && cp -r node_modules/@excalidraw/excalidraw/dist/prod/fonts public/fonts
RUN npm run build

# --- runtime --------------------------------------------------------------------
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
COPY --from=build /src/public ./public
# CLI (docker exec [-it] hivora-hub hivora-hub <command>) and the client-address preload
COPY scripts/cli.mjs scripts/client-ip.mjs ./scripts/
COPY lib/server/schema.mjs lib/server/vault.mjs ./lib/server/
RUN printf '#!/bin/sh\nexec node /app/scripts/cli.mjs "$@"\n' > /usr/local/bin/hivora-hub && chmod 755 /usr/local/bin/hivora-hub \
 && deluser --remove-home node && adduser -D -H -u 1000 hivora \
 && install -d -m 700 -o hivora -g hivora /opt/hivora-hub/data
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0 \
    HIVORA_HUB_DB=/opt/hivora-hub/data/hub.db HIVORA_HUB_KEY_FILE=/run/secrets/master_key
USER hivora
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
    CMD wget -qO- http://127.0.0.1:8080/api/health/ || exit 1
CMD ["node", "--import", "/app/scripts/client-ip.mjs", "server.js"]

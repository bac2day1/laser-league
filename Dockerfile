FROM node:22-alpine

LABEL org.opencontainers.image.source="https://github.com/bac2day1/laser-league" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"

ENV NODE_ENV=production \
    PORT=5177 \
    LL_DATA_DIR=/data \
    AUTO_UPDATE=0

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY serve.mjs ./
COPY server ./server
COPY shared ./shared
COPY client ./client
COPY game ./game
COPY docs/*.html ./docs/
COPY assets ./assets

# Accounts, scores and friend boards live here; mount a volume to keep them across updates
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node

EXPOSE 5177
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/ping || exit 1

CMD ["node", "serve.mjs"]

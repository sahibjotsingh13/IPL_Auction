FROM node:24-bookworm-slim AS build
WORKDIR /game
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /game
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DB_PATH=/game/storage/auction.sqlite
COPY --from=build --chown=node:node /game/node_modules ./node_modules
COPY --from=build --chown=node:node /game/dist ./dist
COPY --chown=node:node server ./server
COPY --chown=node:node data/manifest.json ./data/manifest.json
COPY --chown=node:node data/seasons ./data/seasons
RUN mkdir -p storage && chown node:node storage
USER node
VOLUME ["/game/storage"]
EXPOSE 3000
CMD ["node", "server/index.mjs"]

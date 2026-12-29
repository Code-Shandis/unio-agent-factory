# Build context: repository root. The isolated agent runtime.
FROM node:22-alpine AS build
WORKDIR /app
COPY agent-sdk/package*.json ./
RUN npm ci
COPY agent-sdk/tsconfig.json ./
COPY agent-sdk/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY agent-sdk/package.json ./
USER node
EXPOSE 8090
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1:8090/health/live || exit 1
CMD ["node", "dist/server.js"]

FROM node:20-alpine
WORKDIR /app
# Install with the workspace manifests first so the layer caches.
COPY package.json ./
COPY apps/server/package.json apps/server/package.json
COPY packages/rules-engine/package.json packages/rules-engine/package.json
RUN npm install --workspaces --include-workspace-root --no-audit --no-fund
COPY . .
ENV NODE_ENV=production
EXPOSE 4000
CMD ["npx", "tsx", "apps/server/src/index.ts"]

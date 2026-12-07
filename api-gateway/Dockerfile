FROM node:22-alpine

RUN npm install -g pnpm@10.33.0

WORKDIR /app

# 1. SDK (the gateway uses auth-sdk for the early token check; it has no database)
COPY auth-sdk ./auth-sdk
RUN cd auth-sdk && pnpm install && pnpm run build

# 2. Deps
WORKDIR /app/api-gateway
COPY api-gateway/package.json api-gateway/pnpm-lock.yaml* api-gateway/pnpm-workspace.yaml* ./
RUN pnpm install --frozen-lockfile

# 3. Source
COPY api-gateway ./
RUN pnpm run build

EXPOSE 8080
CMD ["node", "dist/server.js"]

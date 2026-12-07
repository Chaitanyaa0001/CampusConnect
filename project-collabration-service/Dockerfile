FROM node:22-alpine

RUN apk add --no-cache openssl && npm install -g pnpm@10.33.0

WORKDIR /app

# 1. SDKs (collab uses auth-sdk and events-sdk)
COPY auth-sdk ./auth-sdk
COPY events-sdk ./events-sdk
RUN cd auth-sdk && pnpm install && pnpm run build
RUN cd events-sdk && pnpm install && pnpm run build

# 2. Service deps
WORKDIR /app/project-collabration-service
COPY project-collabration-service/package.json project-collabration-service/pnpm-lock.yaml* project-collabration-service/pnpm-workspace.yaml* ./
COPY project-collabration-service/prisma ./prisma
RUN pnpm install --frozen-lockfile

# 3. Service source
COPY project-collabration-service ./
ARG DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN pnpm prisma generate
RUN pnpm run build

EXPOSE 3004
# Apply pending migrations, then start. `exec` makes node PID 1 so SIGTERM reaches it (graceful shutdown).
CMD ["sh", "-c", "pnpm prisma migrate deploy && exec node dist/server.js"]

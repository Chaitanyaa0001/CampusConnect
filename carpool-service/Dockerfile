FROM node:22-alpine

RUN apk add --no-cache openssl && npm install -g pnpm@10.33.0

WORKDIR /app

# 1. SDKs (carpool uses auth-sdk and events-sdk)
COPY auth-sdk ./auth-sdk
COPY events-sdk ./events-sdk
RUN cd auth-sdk && pnpm install && pnpm run build
RUN cd events-sdk && pnpm install && pnpm run build

# 2. Service deps
WORKDIR /app/carpool-service
COPY carpool-service/package.json carpool-service/pnpm-lock.yaml* carpool-service/pnpm-workspace.yaml* ./
COPY carpool-service/prisma ./prisma
RUN pnpm install --frozen-lockfile

# 3. Service source
COPY carpool-service ./
ARG DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN pnpm prisma generate
RUN pnpm run build

EXPOSE 3002
# Apply pending migrations, then start. `exec` makes node PID 1 so SIGTERM reaches it (graceful shutdown).
CMD ["sh", "-c", "pnpm prisma migrate deploy && exec node dist/server.js"]

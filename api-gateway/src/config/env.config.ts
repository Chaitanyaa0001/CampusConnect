import dotenv from "dotenv";
dotenv.config();

// Upstream URLs: the defaults are the direct service ports on localhost (running everything with
// `pnpm dev`). Docker Compose overrides them with the service names (http://auth-service:3000 ...).
const url = (key: string, fallback: string) => {
  const v = (process.env[key] ?? fallback).trim().replace(/\/+$/, ""); // no trailing slash
  try {
    new URL(v);
  } catch {
    throw new Error(`${key} must be a full URL like http://localhost:3000 (got "${v}")`);
  }
  return v;
};

const positiveInt = (key: string, fallback: number) => {
  const v = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(v) || v < 1) throw new Error(`${key} must be a positive whole number`);
  return v;
};

// Load testing only. Refused in production on purpose (same rule as the services).
const rateLimitDisabled = process.env.RATE_LIMIT_DISABLED === "true";
if (rateLimitDisabled && process.env.NODE_ENV === "production") {
  throw new Error("RATE_LIMIT_DISABLED must not be set in production");
}

const port = Number.parseInt(process.env.PORT ?? "8080", 10);
if (!Number.isInteger(port) || port < 1) throw new Error("PORT must be a positive whole number");

export const env = {
  PORT: port,
  NODE_ENV: process.env.NODE_ENV ?? "development",
  AUTH_SERVICE_URL: url("AUTH_SERVICE_URL", "http://127.0.0.1:3000"),
  USER_SERVICE_URL: url("USER_SERVICE_URL", "http://127.0.0.1:3001"),
  CARPOOL_SERVICE_URL: url("CARPOOL_SERVICE_URL", "http://127.0.0.1:3002"),
  LOST_FOUND_SERVICE_URL: url("LOST_FOUND_SERVICE_URL", "http://127.0.0.1:3003"),
  COLLAB_SERVICE_URL: url("COLLAB_SERVICE_URL", "http://127.0.0.1:3004"),
  CHAT_SERVICE_URL: url("CHAT_SERVICE_URL", "http://127.0.0.1:3005"),

  // Shared store for the rate limit, so several gateway copies count together.
  // Not set = counters are kept in this process's memory (fine for one copy / local runs).
  REDIS_URL: process.env.REDIS_URL?.trim() || undefined,
  RATE_LIMIT_PER_MINUTE: positiveInt("GATEWAY_RATE_LIMIT", 300), // per user (or per IP without a token)
  RATE_LIMIT_DISABLED: rateLimitDisabled,
  // How many proxies in front of the gateway to trust for the client IP (X-Forwarded-For).
  // 0 = the gateway is reached directly (local, Compose). Set 1 behind ONE load balancer / nginx.
  // Trusting a proxy that is not there would let a client fake its IP and dodge the rate limit.
  TRUST_PROXY: Number.parseInt(process.env.TRUST_PROXY ?? "0", 10) || 0,
};

// The auth-sdk reads AUTH_JWKS_URI the moment it is imported. By default the public keys come
// from the same auth service the gateway forwards to, so nothing extra has to be configured.
// (This file must be imported BEFORE "auth-sdk": see middleware/auth.ts.)
process.env.AUTH_JWKS_URI ??= `${env.AUTH_SERVICE_URL}/api/v1/jwks`;

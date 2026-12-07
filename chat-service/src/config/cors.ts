import type { CorsOptions } from "cors";

// The SAME file in every service, so CORS behaves the same everywhere (and through the api-gateway,
// which adds no CORS headers of its own).
//
//  - CORS_ORIGINS: comma-separated browser origins, e.g. "http://localhost:3000,https://campusconnect.app".
//    Falls back to CLIENT_URL, then to http://localhost:3000.
//  - Outside production every origin is accepted, so a frontend on any localhost port just works.
//  - Postman, curl and server-to-server calls send no Origin header and are never blocked by CORS.
const allowed = (process.env.CORS_ORIGINS ?? process.env.CLIENT_URL ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, "")) // no trailing slash: browsers never send one
  .filter(Boolean);

const allowAny = process.env.NODE_ENV !== "production";

export const isAllowedOrigin = (origin?: string) => !origin || allowAny || allowed.includes(origin);

export const corsOptions: CorsOptions = {
  // An origin that is not allowed gets no Access-Control-* headers (the browser blocks it).
  // No error is thrown, so the request itself still gets its normal JSON answer.
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
  credentials: true, // the refresh-token cookie of the auth service; harmless for Bearer-only services
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 600, // browsers may cache the preflight answer for 10 minutes
};

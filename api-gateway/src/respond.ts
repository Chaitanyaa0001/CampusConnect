import type { IncomingMessage, ServerResponse } from "node:http";

// The gateway forwards the services' own CORS headers untouched. But an answer the gateway writes
// ITSELF (401, 429, 502, 404) never reaches a service, so it would have no CORS headers and a
// browser would report "CORS error" instead of showing the real status. That would break a
// frontend that refreshes its token on 401. So these answers get the same headers, by the same
// rule as config/cors.ts in every service.
const allowed = (process.env.CORS_ORIGINS ?? process.env.CLIENT_URL ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const allowAny = process.env.NODE_ENV !== "production";

const setCors = (req: IncomingMessage, res: ServerResponse) => {
  const origin = req.headers.origin;
  if (!origin || !(allowAny || allowed.includes(origin))) return;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Vary", "Origin");
};

// Every answer written by the gateway itself goes through here.
export const sendJson = (req: IncomingMessage, res: ServerResponse, status: number, body: object) => {
  if (res.headersSent) return;
  setCors(req, res);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
};

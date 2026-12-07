import express from "express";
import { env } from "./config/env.config.js"; // first: it also tells the auth-sdk where the public keys are
import { identify, requireAuth } from "./middleware/auth.js";
import { globalLimiter } from "./middleware/rateLimit.js";
import { proxies } from "./proxy.js";
import { sendJson } from "./respond.js";
import { routes } from "./routes.js";

const app = express();

app.set("trust proxy", env.TRUST_PROXY); // see TRUST_PROXY in config/env.config.ts
app.disable("x-powered-by");

// NO express.json() and NO cors() here, on purpose:
//  - the body must reach the service untouched (JSON, and multipart uploads for photos);
//  - every service answers CORS itself (same allow-list everywhere), so adding it here too
//    would send the Access-Control-* headers twice and browsers reject that.
//    (Answers the gateway writes itself get their CORS headers in respond.ts.)

// liveness of the gateway itself
app.get("/health", (_req, res) => res.status(200).json({ status: "ok" }));

// one look at every service behind the gateway (for debugging a local/Compose setup)
app.get("/health/services", async (_req, res) => {
  const results = await Promise.all(
    routes.map(async (r) => {
      try {
        const response = await fetch(`${r.target}${r.health}`, { signal: AbortSignal.timeout(3000) });
        return { name: r.name, target: r.target, prefixes: r.prefixes, up: response.ok, status: response.status };
      } catch {
        return { name: r.name, target: r.target, prefixes: r.prefixes, up: false, status: null };
      }
    })
  );
  const allUp = results.every((r) => r.up);
  return res.status(allUp ? 200 : 503).json({ status: allUp ? "ok" : "degraded", services: results });
});

// The door. Order matters:
//  1. identify     who is calling? (valid token -> req.user; nobody is rejected yet)
//  2. globalLimiter  one generous limit per user, or per IP without a valid token
//  3. requireAuth  no valid token on a protected route -> 401 here, the service is never reached
// WebSocket upgrades do not pass through Express: the chat service authenticates sockets itself.
app.use(identify, globalLimiter, requireAuth);

// Mounted at the root (not at a path): Express would strip a mount path from req.url and the
// service would then receive the wrong path. Each proxy picks its own requests with pathFilter.
for (const { proxy } of proxies) app.use(proxy);

app.use((req, res) => sendJson(req, res, 404, { success: false, message: "Not found" }));

export default app;

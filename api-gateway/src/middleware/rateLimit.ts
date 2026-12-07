import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Store } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { createClient } from "redis";
import { env } from "../config/env.config.js";
import { sendJson } from "../respond.js";

// With REDIS_URL the counters live in Redis, so every copy of the gateway counts together.
// Without it they live in this process's memory (one copy / local runs).
let closeStore: () => Promise<void> = async () => {};
// false only while Redis is configured but unreachable: the limiter is skipped for that time,
// so the API keeps working (and the log is not flooded with one error per request).
let storeUsable: () => boolean = () => true;

const createStore = (): Store | undefined => {
  if (!env.REDIS_URL) {
    console.warn("[gateway] REDIS_URL is not set: rate-limit counters are kept in memory (one gateway copy only)");
    return undefined; // express-rate-limit's built-in memory store
  }

  const client = createClient({
    url: env.REDIS_URL,
    // Redis down: fail the command at once (the limiter then lets the request through, see
    // passOnStoreError) instead of queueing commands and making every request wait.
    disableOfflineQueue: true,
    socket: { reconnectStrategy: (retries) => Math.min(retries * 200, 3000) },
  });
  let wasDown = false;
  client.on("error", (e: Error) => {
    if (!wasDown) console.error(`[gateway] redis unavailable, rate limit is not enforced until it is back: ${e.message}`);
    wasDown = true;
  });
  client.on("ready", () => {
    console.log("[gateway] redis connected (rate-limit store)");
    wasDown = false;
  });
  client.connect().catch(() => {}); // keeps retrying in the background; errors are logged above
  storeUsable = () => client.isReady;
  closeStore = async () => {
    await client.close().catch(() => {});
  };

  // The store sends its first command the moment it is created, a few milliseconds before the
  // connection is up. Give the connection a short moment instead of failing that first command.
  // If Redis really is down this waits at most 2 seconds once per command and then fails, which
  // the limiter treats as "let the request through".
  const whenReady = () =>
    client.isReady
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer);
            client.off("ready", done);
            resolve();
          };
          const timer = setTimeout(done, wasDown ? 0 : 2000); // known to be down: do not wait at all
          client.once("ready", done);
        });

  return new RedisStore({
    prefix: "gateway:rl:",
    sendCommand: async (...args: string[]) => {
      await whenReady();
      return client.sendCommand(args);
    },
  });
};

// ONE generous limit for everything that passes through the gateway: a safety net against floods
// and runaway clients. The specific rules ("10 rides per hour", "10 logins per 15 minutes") stay
// in the services, which know what they mean.
export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.RATE_LIMIT_PER_MINUTE,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  store: createStore(),
  passOnStoreError: true, // Redis trouble must not take the whole API down
  // Per USER when the token is valid (a campus shares a few public IPs), per IP otherwise.
  keyGenerator: (req: Request) => (req.user ? `user:${req.user.userId}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`),
  // health checks are called constantly by Docker / load balancers; preflights carry no identity
  skip: (req: Request) =>
    env.RATE_LIMIT_DISABLED ||
    !storeUsable() || req.method === "OPTIONS" || req.path.endsWith("/health") || req.path.endsWith("/ready"),
  handler: (req, res) => sendJson(req, res, 429, { success: false, message: "Too many requests, slow down" }),
});

export const closeRateLimitStore = () => closeStore();

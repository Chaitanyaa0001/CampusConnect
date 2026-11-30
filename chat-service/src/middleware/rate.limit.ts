import rateLimit from "express-rate-limit";

// Load testing: RATE_LIMIT_DISABLED=true. Refused in production on purpose.
const disabled = process.env.RATE_LIMIT_DISABLED === "true";
if (disabled && process.env.NODE_ENV === "production") {
  throw new Error("RATE_LIMIT_DISABLED must not be set in production");
}

// Both REST limiters run AFTER authenticate, so they are per USER, not per IP
// (a whole campus shares a few public IPs).
const perUser = (req: { user?: { userId: string } }) => req.user?.userId ?? "anonymous";

export const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.READ_RATE_LIMIT) || 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: perUser,
  message: { success: false, message: "Too many requests, slow down" },
  skip: () => disabled,
});

export const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.REPORT_RATE_LIMIT) || 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: perUser,
  message: { success: false, message: "Too many reports, try again later" },
  skip: () => disabled,
});

// Fixed-window limiter for socket events. It lives in this process's memory: with several
// replicas every replica counts on its own (move it to Redis when you scale out).
class SocketRateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor() {
    setInterval(() => {
      const now = Date.now();
      for (const [key, v] of this.hits) if (v.resetAt <= now) this.hits.delete(key);
    }, 60_000).unref();
  }

  allow(key: string, max: number, windowMs: number): boolean {
    if (disabled) return true;
    const now = Date.now();
    const cur = this.hits.get(key);
    if (!cur || cur.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    cur.count++;
    return cur.count <= max;
  }
}

export const socketLimiter = new SocketRateLimiter();
import "../config/env.config.js"; // MUST stay above "auth-sdk": it sets AUTH_JWKS_URI, which the SDK reads on import
import type { NextFunction, Request, Response } from "express";
import { AuthError, verifyAccessToken } from "auth-sdk";
import { sendJson } from "../respond.js";

// Routes that work without an access token. Everything else needs one.
//  - /api/v1/auth/*: signup, signin, verify-email, resend-verification, refresh, logout
//    (refresh and logout use the refresh COOKIE; the auth service checks it)
//  - /api/v1/jwks: the public keys
//  - /api/v1/chat/socket.io: the Socket.IO handshake; the chat service checks the token itself
//    (it can arrive in the handshake payload, which the gateway cannot see)
//  - .../health and .../ready of every service
const PUBLIC_PREFIXES = ["/api/v1/auth", "/api/v1/jwks", "/api/v1/chat/socket.io"];

export const isPublic = (req: Request) => {
  if (req.method === "OPTIONS") return true; // CORS preflight: browsers never send a token with it
  const path = req.path;
  if (PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return true;
  return path.endsWith("/health") || path.endsWith("/ready");
};

const bearer = (header?: string) => (header?.startsWith("Bearer ") ? header.slice(7).trim() || undefined : undefined);

// Step 1 (before the rate limit): find out WHO is calling, without rejecting anybody yet.
// The rate limit needs this to count per user; a caller with a bad token is counted per IP.
export const identify = async (req: Request, res: Response, next: NextFunction) => {
  const token = bearer(req.headers.authorization);
  if (!token) return next();
  try {
    req.user = await verifyAccessToken(token);
  } catch (err) {
    res.locals.authError = err instanceof AuthError ? err : new AuthError("Invalid token", "TOKEN_INVALID");
  }
  next();
};

// Step 2 (after the rate limit): stop requests without a valid token before they reach a service.
// This is an EARLY check, not the only one: every service still verifies the token itself, so a
// service stays safe when it is called on its own port. The Authorization header is forwarded as is.
// The answers have the same shape as the ones the services give.
export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  if (isPublic(req) || req.user) return next();
  const err = res.locals.authError as AuthError | undefined;
  if (err) return sendJson(req, res, 401, { success: false, code: err.code, message: err.message });
  return sendJson(req, res, 401, { success: false, code: "TOKEN_MISSING", message: "Unauthorized" });
};

import { env } from "./config/env.config.js";

export interface Route {
  name: string;
  prefixes: string[]; // public path prefixes, forwarded UNCHANGED (the services mount the same paths)
  target: string;
  health: string; // path on the service that answers 200 without a token
  ws?: boolean; // also forward WebSocket upgrades (Socket.IO)
}

// One row per service. The paths are not rewritten: /api/v1/carpool/123 on the gateway is
// /api/v1/carpool/123 on the carpool service, so a request works the same on either port.
export const routes: Route[] = [
  {
    name: "auth",
    prefixes: ["/api/v1/auth", "/api/v1/jwks"],
    target: env.AUTH_SERVICE_URL,
    health: "/api/v1/auth/health",
  },
  {
    name: "user",
    prefixes: ["/api/v1/profile"],
    target: env.USER_SERVICE_URL,
    health: "/api/v1/profile/health",
  },
  {
    name: "carpool",
    prefixes: ["/api/v1/carpool"],
    target: env.CARPOOL_SERVICE_URL,
    health: "/api/v1/carpool/health",
  },
  {
    name: "lost-found",
    prefixes: ["/api/v1/lost-found"],
    target: env.LOST_FOUND_SERVICE_URL,
    health: "/api/v1/lost-found/health",
  },
  {
    name: "collab",
    prefixes: ["/api/v1/projects"],
    target: env.COLLAB_SERVICE_URL,
    health: "/api/v1/projects/health",
  },
  {
    // REST and the socket live under the same prefix: /api/v1/chat/socket.io is the Socket.IO path
    name: "chat",
    prefixes: ["/api/v1/chat"],
    target: env.CHAT_SERVICE_URL,
    health: "/api/v1/chat/health",
    ws: true,
  },
];

// "/api/v1/auth" matches "/api/v1/auth" and "/api/v1/auth/...", but NOT "/api/v1/authority"
export const matches = (route: Route, pathname: string) =>
  route.prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

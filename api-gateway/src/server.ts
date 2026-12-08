import http from "node:http";
import { Request,Response } from "express";
import type { Socket } from "node:net";
import { env } from "./config/env.config.js";
import { closeRateLimitStore } from "./middleware/rateLimit.js";
import { proxies } from "./proxy.js";
import { matches } from "./routes.js";
import app from "./app.js";

const server = http.createServer(app);

// WebSocket upgrades never pass through Express: hand them to the proxy of the route that owns the path.
// Today that is only chat (/api/v1/chat/socket.io). Anything else is refused.
server.on("upgrade", (req: Request, socket: Socket, head: Buffer) => {
  const pathname = new URL(req.url ?? "/", "http://gateway").pathname;
  const hit = proxies.find(({ route }) => route.ws && matches(route, pathname));
  if (!hit) {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  hit.proxy.upgrade(req, socket as Socket, head);
});

server.listen(env.PORT, () => {
  console.log(`API gateway running on port ${env.PORT}`);
  for (const { route } of proxies) {
    console.log(`  ${route.prefixes.join(", ")} -> ${route.target}${route.ws ? " (http + websocket)" : ""}`);
  }
});

const shutdown = (signal: string) => {
  console.log(`[shutdown] ${signal} received`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => closeRateLimitStore().finally(() => process.exit(0)));
  server.closeAllConnections(); // open sockets (chat) would otherwise keep the server alive
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

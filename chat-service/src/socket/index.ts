import type http from "node:http";
import { Server } from "socket.io";
import { authenticateSocket, disconnectOnExpiry } from "auth-sdk";
import { env } from "../config/env.config.js";
import { corsOptions } from "../config/cors.js";
import { upsertChatUser } from "../services/chatUser.service.js";
import { getSocketUser, userRoom } from "./helper.js";
import { release, tryAcquire } from "./connections.js";
import { registerDmHandlers } from "./dmHandler.js";
import { registerPublicHandlers } from "./publicHandler.js";

export const createSocketServer = (httpServer: http.Server) => {
  const io = new Server(httpServer, {
    path: "/api/v1/chat/socket.io", // under /api/v1/chat/, so one nginx location serves REST and sockets
    cors: corsOptions, // same rule as REST: see config/cors.ts
    // websocket only: no long-polling fallback, so no sticky sessions are needed when you run several replicas.
    // The client must also set transports: ["websocket"].
    transports: ["websocket"],
    maxHttpBufferSize: 10_000, // 10 KB per event: a message is at most 2000 characters
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });

  // Nobody connects without a valid ACCESS token (checked against the auth service's public key).
  // The token goes in the handshake, never in a cookie, so cross-site socket hijacking is not possible.
  io.use((socket, next) => authenticateSocket(socket, next));

  io.on("connection", (socket) => {
    const user = getSocketUser(socket);

    if (!tryAcquire(user.userId, env.MAX_SOCKETS_PER_USER)) {
      socket.emit("chat:error", { message: "Too many open connections" });
      socket.disconnect(true);
      return;
    }
    socket.on("disconnect", () => release(user.userId));

    socket.join(userRoom(user.userId));

    // when the 15 minute access token expires the socket is dropped; the client reconnects with a fresh one
    disconnectOnExpiry(socket as unknown as Parameters<typeof disconnectOnExpiry>[0]);

    // makes sure other users can find me, even if my verification event was missed
    upsertChatUser(user.userId, user.username).catch((e) => console.error("[chat] upsertChatUser failed", e));

    registerDmHandlers(io, socket);
    registerPublicHandlers(socket);
  });

  return io;
};
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { corsOptions } from "./config/cors.js";
import chatRoutes from "./routes/chat.route.js";
import { prisma } from "./utils/prisma.client.js";
import { globalErrorHandler } from "./error/errorHandler.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors(corsOptions)); // one shared rule for every service: see config/cors.ts
app.use(express.json({ limit: "10kb" }));

// liveness: the process is up
app.get("/api/v1/chat/health", (_req, res) => res.status(200).json({ status: "ok" }));
// readiness: the database answers (use this one for ECS / load balancer checks)
app.get("/api/v1/chat/ready", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: "ready" });
  } catch {
    return res.status(503).json({ status: "not ready" });
  }
});

// health/ready are registered BEFORE this so they are not caught by authenticate.
// The socket path /api/v1/chat/socket.io never gets here: Socket.IO answers it first.
app.use("/api/v1/chat", chatRoutes);

app.use((_req, res) => res.status(404).json({ success: false, message: "Not found" }));
app.use(globalErrorHandler); // must be LAST

export default app;
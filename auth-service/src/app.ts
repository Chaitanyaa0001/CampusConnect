import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/authWrapper.route.js";
import jwksRoutes from "./routes/jwks.route.js";
import { corsOptions } from "./config/cors.js";
import { prisma } from "./lib/prisma.js";
import {globalErrorHandler} from "./error/errorHandler.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors(corsOptions)); // one shared rule for every service: see config/cors.ts
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// liveness. /api/v1/auth/health is the one to use through the api-gateway (every service has
// /api/v1/<its prefix>/health); /api/v1/health is kept for existing checks on the direct port.
app.get(["/api/v1/health", "/api/v1/auth/health"], (_req, res) => res.status(200).json({ status: "ok" }));
// readiness: the database answers
app.get(["/api/v1/ready", "/api/v1/auth/ready"], async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: "ready" });
  } catch {
    return res.status(503).json({ status: "not ready" });
  }
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/jwks", jwksRoutes);

app.use((_req, res) => res.status(404).json({ success: false, message: "Not found" }));
app.use(globalErrorHandler); // must be LAST

export default app;
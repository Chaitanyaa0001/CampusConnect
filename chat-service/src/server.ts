import "dotenv/config";
import http from "node:http";
import { env } from "./config/env.config.js";
import { connectRabbitMQ, onShutdown } from "events-sdk";
import { prisma } from "./utils/prisma.client.js";
import { startConsumers } from "./events/consumer.js";
import { startCleanupJob } from "./jobs/cleanup.js";
import { createSocketServer } from "./socket/index.js";
import app from "./app.js";

async function startServer() {
  try {
    await prisma.$connect();
    console.log("Connected to the database successfully.");

    await connectRabbitMQ(env.RABBITMQ_URL);
    await startConsumers();
    const cleanup = startCleanupJob();

    // Express and Socket.IO share ONE http server and one port
    const httpServer = http.createServer(app);
    const io = createSocketServer(httpServer);

    httpServer.listen(env.PORT, () => {
      console.log(`Chat service running on port ${env.PORT}`);
    });

    onShutdown([
      () => clearInterval(cleanup),
      // closes every socket AND the http server
      () => new Promise<void>((resolve) => io.close(() => resolve())),
      () => prisma.$disconnect(),
    ]);
  } catch (error) {
    console.error("Failed to start chat service:", error);
    process.exit(1);
  }
}

startServer();
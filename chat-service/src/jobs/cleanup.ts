import { prisma } from "../utils/prisma.client.js";
import { env } from "../config/env.config.js";

// The public room is a live feed, not an archive: old messages are deleted.
// Private messages are kept. Reports are kept (they hold their own copy of the text).
export const startCleanupJob = () => {
  const run = async () => {
    try {
      const cutoff = new Date(Date.now() - env.PUBLIC_RETENTION_DAYS * 24 * 60 * 60 * 1000);
      await prisma.publicMessage.deleteMany({ where: { createdAt: { lt: cutoff } } });
    } catch (e) {
      console.error("Cleanup failed", e);
    }
  };
  run();
  return setInterval(run, 60 * 60 * 1000);
};
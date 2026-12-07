import { ROUTING_KEY } from "events-sdk";
import { prisma } from "../utils/prisma.client.js";
import { AppError } from "../error/AppError.js";

// owner only
export const deleteProjectService = (id: string, userId: string) =>
  prisma.$transaction(async (tx) => {
    // ownership check and delete in ONE statement: no window between "is it mine?" and "delete it"
    const { count } = await tx.project.deleteMany({ where: { id, userId } });
    // "not found" and "not yours" give the same answer, so project ids cannot be probed
    if (count === 0) throw new AppError("Project not found", 404);

    await tx.outboxEvent.create({
      data: {
        routingKey: ROUTING_KEY.PROJECT_DELETED,
        payload: { userId, entityId: id },
      },
    });
  });

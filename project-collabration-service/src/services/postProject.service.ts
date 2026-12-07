import { ROUTING_KEY } from "events-sdk";
import { prisma } from "../utils/prisma.client.js";
import { projectSelect } from "../types/projectSelect.js";
import type { CreateProjectInput } from "../validator/validator.js";

export const createProjectService = (input: CreateProjectInput, userId: string) =>
  prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        userId,
        title: input.title,
        description: input.description,
        status: input.status,
        isOpen: input.isOpen,
        teamSize: input.teamSize,
        membersNeeded: input.membersNeeded,
        techStack: input.techStack,
        requiredSkills: input.requiredSkills, // was never saved before
      },
      select: projectSelect,
    });

    // same transaction: the project and its event are saved together or not at all
    await tx.outboxEvent.create({
      data: {
        routingKey: ROUTING_KEY.PROJECT_CREATED,
        payload: { userId: project.userId, entityId: project.id },
      },
    });

    return project;
  });

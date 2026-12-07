import { prisma } from "../utils/prisma.client.js";
import { AppError } from "../error/AppError.js";
import { projectSelect } from "../types/projectSelect.js";

export const getProjectByIdService = async (id: string) => {
  const project = await prisma.project.findUnique({ where: { id }, select: projectSelect });
  if (!project) throw new AppError("Project not found", 404);
  return project;
};

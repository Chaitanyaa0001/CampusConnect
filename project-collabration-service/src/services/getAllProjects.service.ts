import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../utils/prisma.client.js";
import { projectSelect } from "../types/projectSelect.js";
import type { ListProjectsQuery } from "../validator/validator.js";

const paginate = (total: number, page: number, limit: number) => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
  hasNext: page * limit < total,
  hasPrev: page > 1,
});

export const listProjectsService = async ({ search, status, page, limit }: ListProjectsQuery) => {
  const where: Prisma.ProjectWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, projects] = await prisma.$transaction([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: projectSelect,
    }),
  ]);

  return { projects, pagination: paginate(total, page, limit) };
};

export const listMyProjectsService = async (userId: string, page: number, limit: number) => {
  const where = { userId };
  const [total, projects] = await prisma.$transaction([
    prisma.project.count({ where }),
    prisma.project.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: projectSelect,
    }),
  ]);

  return { projects, pagination: paginate(total, page, limit) };
};

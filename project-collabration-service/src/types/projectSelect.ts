import type { Prisma } from "../generated/prisma/client.js";

// What a project looks like to the client.
export const projectSelect = {
  id: true,
  userId: true,
  title: true,
  description: true,
  status: true,
  isOpen: true,
  teamSize: true,
  membersNeeded: true,
  techStack: true,
  requiredSkills: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProjectSelect;

import { prisma } from "../utils/prisma.client.js";
import { AppError } from "../error/AppError.js";

export const blockUserService = async (me: string, targetId: string) => {
  if (me === targetId) throw new AppError("You cannot block yourself", 400);
  const target = await prisma.chatUser.findUnique({ where: { id: targetId }, select: { id: true } });
  if (!target) throw new AppError("User not found", 404);

  await prisma.block.upsert({
    where: { blockerId_blockedId: { blockerId: me, blockedId: targetId } },
    update: {},
    create: { blockerId: me, blockedId: targetId },
  });
};

export const unblockUserService = async (me: string, targetId: string) => {
  await prisma.block.deleteMany({ where: { blockerId: me, blockedId: targetId } });
};

// the client also uses this list to hide blocked people in the public room
export const listBlocksService = async (me: string) => {
  const blocks = await prisma.block.findMany({
    where: { blockerId: me },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { blockedId: true, createdAt: true },
  });
  const users = await prisma.chatUser.findMany({
    where: { id: { in: blocks.map((b) => b.blockedId) } },
    select: { id: true, username: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.username]));
  return blocks.map((b) => ({
    userId: b.blockedId,
    username: nameById.get(b.blockedId) ?? "Unknown user",
    blockedAt: b.createdAt,
  }));
};
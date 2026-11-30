import { prisma } from "../utils/prisma.client.js";
import { publicSelect, toPublicDto } from "../types/messageDto.js";
import type { PublicQuery } from "../validator/chat.validator.js";

// public room history: newest first, a cursor walks back in time
export const listPublicService = async ({ limit, cursor }: PublicQuery) => {
  const rows = await prisma.publicMessage.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: publicSelect,
  });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items: items.map(toPublicDto), nextCursor: hasMore ? items[items.length - 1].id : null };
};
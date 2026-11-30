import { prisma } from "../utils/prisma.client.js";
import { pairKey } from "../types/pairkey.js";
import { dmSelect, toDmDto } from "../types/messageDto.js";
import type { DmHistoryQuery } from "../validator/chat.validator.js";

// The conversation is found from (me, other), so a user can only ever reach their OWN threads.
export const getDmHistoryService = async (me: string, otherId: string, { limit, cursor, since }: DmHistoryQuery) => {
  const conversation = await prisma.conversation.findUnique({
    where: { pairKey: pairKey(me, otherId) },
    select: { id: true },
  });
  if (!conversation) return { items: [], nextCursor: null as string | null };

  const dto = (m: Parameters<typeof toDmDto>[0]) => toDmDto(m, m.senderId === me ? otherId : me);

  // catch-up after a reconnect: everything from `since` on, oldest first
  if (since) {
    const rows = await prisma.message.findMany({
      where: { conversationId: conversation.id, createdAt: { gte: since } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 100,
      select: dmSelect,
    });
    return { items: rows.map(dto), nextCursor: null as string | null }; // `gte`: the client drops ids it already has
  }

  // normal scrolling: newest first, a cursor walks back in time
  const rows = await prisma.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: dmSelect,
  });
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items: items.map(dto), nextCursor: hasMore ? items[items.length - 1].id : null };
};
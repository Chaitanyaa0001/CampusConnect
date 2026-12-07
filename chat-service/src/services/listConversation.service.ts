import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../utils/prisma.client.js";
import type { ListConversationsQuery } from "../validator/chat.validator.js";

// The inbox: my conversations, most recent first, with the other person's name and my unread count.
export const listConversationsService = async (me: string, { limit, before }: ListConversationsQuery) => {
  const rows = await prisma.participant.findMany({
    where: { userId: me, ...(before ? { conversation: { lastMessageAt: { lt: before } } } : {}) },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: limit + 1,
    select: {
      conversation: {
        select: {
          id: true,
          lastMessageAt: true,
          lastMessageText: true,
          lastSenderId: true,
          participants: { where: { userId: { not: me } }, select: { userId: true } },
        },
      },
    },
  });

  const hasMore = rows.length > limit;
  const page = (hasMore ? rows.slice(0, limit) : rows).map((r) => r.conversation);
  if (page.length === 0) return { items: [], nextCursor: null as string | null };

  const otherIds = page.flatMap((c) => c.participants.map((p) => p.userId));
  const conversationIds = page.map((c) => c.id);

  const [users, unreadRows] = await Promise.all([
    prisma.chatUser.findMany({ where: { id: { in: otherIds } }, select: { id: true, username: true } }),
    // one query for all unread counts: other people's messages newer than MY lastReadAt
    prisma.$queryRaw<{ conversationId: string; unread: number }[]>`
      SELECT m."conversationId", COUNT(*)::int AS unread
      FROM "Message" m
      JOIN "Participant" p ON p."conversationId" = m."conversationId" AND p."userId" = ${me}
      WHERE m."conversationId" IN (${Prisma.join(conversationIds)})
        AND m."senderId" <> ${me}
        AND m."createdAt" > p."lastReadAt"
      GROUP BY m."conversationId"`,
  ]);

  const nameById = new Map(users.map((u) => [u.id, u.username]));
  const unreadById = new Map(unreadRows.map((r) => [r.conversationId, r.unread]));

  const items = page.map((c) => {
    const otherId = c.participants[0]?.userId ?? "";
    return {
      conversationId: c.id,
      withUser: { id: otherId, username: nameById.get(otherId) ?? "Unknown user" },
      lastMessage: { text: c.lastMessageText, at: c.lastMessageAt, fromMe: c.lastSenderId === me },
      unreadCount: unreadById.get(c.id) ?? 0,
    };
  });

  return { items, nextCursor: hasMore ? page[page.length - 1].lastMessageAt.toISOString() : null };
};
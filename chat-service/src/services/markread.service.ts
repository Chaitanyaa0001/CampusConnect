import { prisma } from "../utils/prisma.client.js";
import { pairKey } from "../types/pairkey.js";

// "I opened this chat": everything in it counts as read from now on.
export const markReadService = async (me: string, otherId: string) => {
  const conversation = await prisma.conversation.findUnique({
    where: { pairKey: pairKey(me, otherId) },
    select: { id: true },
  });
  if (!conversation) return { readAt: null as Date | null }; // nothing to mark

  const readAt = new Date();
  await prisma.participant.updateMany({
    where: { conversationId: conversation.id, userId: me },
    data: { lastReadAt: readAt },
  });
  return { readAt };
};
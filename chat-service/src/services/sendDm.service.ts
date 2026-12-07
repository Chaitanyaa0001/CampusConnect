import { Prisma } from "../generated/prisma/client.js";
import type { RefType } from "../generated/prisma/client.js";
import { prisma } from "../utils/prisma.client.js";
import { AppError } from "../error/AppError.js";
import { pairKey } from "../types/pairkey.js";
import { dmSelect } from "../types/messageDto.js";

export interface SendDmInput {
  toUserId: string;
  text: string;
  clientMsgId: string;
  ref?: { type: RefType; id: string; title: string };
}

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// Get or create the one conversation for this pair. Done OUTSIDE the message transaction: a failed
// insert would abort a Postgres transaction, and two first messages can arrive at the same moment.
const ensureConversation = async (key: string, senderId: string, toUserId: string) => {
  const found = await prisma.conversation.findUnique({ where: { pairKey: key }, select: { id: true } });
  if (found) return found.id;
  try {
    const created = await prisma.conversation.create({
      data: {
        pairKey: key,
        participants: {
          create: [
            { userId: senderId },
            { userId: toUserId, lastReadAt: new Date(0) }, // the first message is unread for the recipient
          ],
        },
      },
      select: { id: true },
    });
    return created.id;
  } catch (e) {
    if (isUniqueViolation(e)) {
      const again = await prisma.conversation.findUnique({ where: { pairKey: key }, select: { id: true } });
      if (again) return again.id; // the other request won the race
    }
    throw e;
  }
};

export const sendDmService = async (senderId: string, input: SendDmInput) => {
  if (input.toUserId === senderId) throw new AppError("You cannot message yourself", 400);

  const recipient = await prisma.chatUser.findUnique({ where: { id: input.toUserId }, select: { id: true } });
  if (!recipient) throw new AppError("User not found", 404);

  // blocked in EITHER direction: nobody can message someone who blocked them, or whom they blocked
  const blocked = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: senderId, blockedId: input.toUserId },
        { blockerId: input.toUserId, blockedId: senderId },
      ],
    },
    select: { blockerId: true },
  });
  if (blocked) throw new AppError("You can't message this user", 403);

  const conversationId = await ensureConversation(pairKey(senderId, input.toUserId), senderId, input.toUserId);
  const uniqueKey = { conversationId_senderId_clientMsgId: { conversationId, senderId, clientMsgId: input.clientMsgId } };

  try {
    return await prisma.$transaction(async (tx) => {
      // the same clientMsgId again = the client retried: return the saved message, create nothing
      const existing = await tx.message.findUnique({ where: uniqueKey, select: dmSelect });
      if (existing) return { message: existing, duplicate: true as const };

      const message = await tx.message.create({
        data: {
          conversationId,
          senderId,
          text: input.text,
          clientMsgId: input.clientMsgId,
          refType: input.ref?.type,
          refId: input.ref?.id,
          refTitle: input.ref?.title,
        },
        select: dmSelect,
      });

      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: message.createdAt, lastMessageText: input.text.slice(0, 100), lastSenderId: senderId },
      });
      // I have obviously read everything up to my own message
      await tx.participant.update({
        where: { conversationId_userId: { conversationId, userId: senderId } },
        data: { lastReadAt: message.createdAt },
      });

      return { message, duplicate: false as const };
    });
  } catch (e) {
    // two identical retries at the same instant: the loser lands here
    if (isUniqueViolation(e)) {
      const existing = await prisma.message.findUnique({ where: uniqueKey, select: dmSelect });
      if (existing) return { message: existing, duplicate: true as const };
    }
    throw e;
  }
};
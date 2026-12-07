import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../utils/prisma.client.js";
import { publicSelect } from "../types/messageDto.js";

export const sendPublicService = async (
  sender: { userId: string; username: string },
  input: { text: string; clientMsgId: string }
) => {
  const uniqueKey = { senderId_clientMsgId: { senderId: sender.userId, clientMsgId: input.clientMsgId } };

  // the same clientMsgId again = the client retried: return the saved message
  const existing = await prisma.publicMessage.findUnique({ where: uniqueKey, select: publicSelect });
  if (existing) return { message: existing, duplicate: true as const };

  try {
    const message = await prisma.publicMessage.create({
      data: {
        senderId: sender.userId,
        senderName: sender.username, // name taken from the verified token, never from the client
        text: input.text,
        clientMsgId: input.clientMsgId,
      },
      select: publicSelect,
    });
    return { message, duplicate: false as const };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const again = await prisma.publicMessage.findUnique({ where: uniqueKey, select: publicSelect });
      if (again) return { message: again, duplicate: true as const };
    }
    throw e;
  }
};
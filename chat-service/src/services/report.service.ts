import { prisma } from "../utils/prisma.client.js";
import { AppError } from "../error/AppError.js";
import type { CreateReportInput } from "../validator/chat.validator.js";

export const createReportService = async (reporterId: string, input: CreateReportInput) => {
  if (input.targetUserId === reporterId) throw new AppError("You cannot report yourself", 400);

  const target = await prisma.chatUser.findUnique({ where: { id: input.targetUserId }, select: { id: true } });
  if (!target) throw new AppError("User not found", 404);

  // Copy the reported message's text into the report: public messages are deleted after a few days
  // and a moderator must still see what was said.
  let messageText: string | undefined;
  if (input.messageId) {
    if (input.scope === "DM") {
      // only a message from a thread the REPORTER is part of: you cannot probe other people's chats
      const m = await prisma.message.findFirst({
        where: {
          id: input.messageId,
          senderId: input.targetUserId,
          conversation: { participants: { some: { userId: reporterId } } },
        },
        select: { text: true },
      });
      if (!m) throw new AppError("Message not found", 404);
      messageText = m.text;
    } else {
      const m = await prisma.publicMessage.findFirst({
        where: { id: input.messageId, senderId: input.targetUserId },
        select: { text: true },
      });
      if (!m) throw new AppError("Message not found", 404);
      messageText = m.text;
    }
  }

  await prisma.report.create({
    data: {
      reporterId,
      targetUserId: input.targetUserId,
      scope: input.scope,
      messageId: input.messageId,
      messageText,
      reason: input.reason,
    },
  });
};
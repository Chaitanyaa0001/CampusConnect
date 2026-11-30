import { prisma } from "../utils/prisma.client.js";

// Called by the USER_EMAIL_VERIFIED consumer and whenever a user connects, so the table
// fills itself even for users who were verified before the chat service existed.
export const upsertChatUser = (id: string, username: string) =>
  prisma.chatUser.upsert({
    where: { id },
    update: { username },
    create: { id, username },
  });
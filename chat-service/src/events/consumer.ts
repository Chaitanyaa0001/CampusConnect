import { assertConsumerQueue, consumeEvents, ROUTING_KEY } from "events-sdk";
import { upsertChatUser } from "../services/chatUser.service.js";

interface UserEmailVerifiedEvent {
  userId: string;
  email: string;
  username: string;
}

const QUEUE = "chat.user.queue";
const DLQ = "chat.user.dlq";

// Keeps the local ChatUser table in step with new accounts.
export const startConsumers = async () => {
  await assertConsumerQueue({
    queue: QUEUE,
    dlq: DLQ,
    dlqRoutingKey: DLQ,
    routingKeys: [ROUTING_KEY.USER_EMAIL_VERIFIED],
    retryDelayMs: 5000,
  });

  await consumeEvents<UserEmailVerifiedEvent>(QUEUE, async ({ data }) => {
    if (!data.userId || !data.username) throw new Error("Invalid user email verified event");
    // upsert is idempotent, so a duplicate event changes nothing. The email is NOT stored.
    await upsertChatUser(data.userId, data.username);
  });
};
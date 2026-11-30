import type { Socket } from "socket.io";
import { z } from "zod";
import { publicSendSchema } from "../validator/chat.validator.js";
import { sendPublicService } from "../services/sendPublic.service.js";
import { toPublicDto } from "../services/messageDto.js";
import { onEvent, PUBLIC_ROOM } from "./helpers.js";

export const registerPublicHandlers = (socket: Socket) => {
  // Only sockets that joined the room get public messages, so users who are not on the
  // public page do not receive (or pay for) every message.
  onEvent(socket, "public:join", z.unknown(), { max: 10, windowMs: 10_000 }, async () => {
    await socket.join(PUBLIC_ROOM);
    return { joined: true };
  });

  onEvent(socket, "public:leave", z.unknown(), { max: 10, windowMs: 10_000 }, async () => {
    await socket.leave(PUBLIC_ROOM);
    return { left: true };
  });

  // client -> server: public:send { text, clientMsgId }
  onEvent(socket, "public:send", publicSendSchema, { max: 5, windowMs: 10_000 }, async (user, payload) => {
    const { message, duplicate } = await sendPublicService(user, payload);
    const dto = toPublicDto(message);
    if (!duplicate) socket.to(PUBLIC_ROOM).emit("public:new", dto); // everyone in the room except me (I get the ack)
    return dto;
  });
};
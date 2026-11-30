import type { Server, Socket } from "socket.io";
import { dmReadSchema, dmSendSchema } from "../validator/chat.validator.js";
import { sendDmService } from "../services/sendDm.service.js";
import { markReadService } from "../services/markread.service.js";
import { toDmDto } from "../types/messageDto.js";
import { onEvent, userRoom } from "../socket/helper.js";

export const registerDmHandlers = (io: Server, socket: Socket) => {
  // client -> server: dm:send { toUserId, text, clientMsgId, ref? }   (answered through the ack)
  onEvent(socket, "dm:send", dmSendSchema, { max: 20, windowMs: 10_000 }, async (user, payload) => {
    const { message, duplicate } = await sendDmService(user.userId, payload);
    const dto = toDmDto(message, payload.toUserId);

    if (!duplicate) {
      // saved first, announced after: nobody is told about a message that failed to save
      io.to(userRoom(payload.toUserId)).emit("dm:new", dto); // the recipient, on every tab and device
      socket.to(userRoom(user.userId)).emit("dm:new", dto); // my OTHER tabs (this socket gets the ack)
    }
    return dto;
  });

  // client -> server: dm:read { withUserId }    "I opened this chat"
  onEvent(socket, "dm:read", dmReadSchema, { max: 30, windowMs: 10_000 }, async (user, payload) => {
    const { readAt } = await markReadService(user.userId, payload.withUserId);
    // the other person can show "seen"
    if (readAt) io.to(userRoom(payload.withUserId)).emit("dm:read", { byUserId: user.userId, readAt });
    return { readAt };
  });
};
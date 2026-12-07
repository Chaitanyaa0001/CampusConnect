import type { Socket } from "socket.io";
import type { z } from "zod";
import type { TokenPayload } from "auth-sdk";
import { AppError } from "../error/AppError.js";
import { socketLimiter } from "../middleware/rate.limit.js";

export type SocketUser = { userId: string; username: string };

// socket.data.user was set by authenticateSocket from the VERIFIED token
export const getSocketUser = (socket: Socket): SocketUser => {
  const u = socket.data.user as TokenPayload;
  return { userId: u.userId, username: u.username };
};

// every tab or device of a user joins this room, so a message reaches all of them
export const userRoom = (userId: string) => `user:${userId}`;
export const PUBLIC_ROOM = "public";

type Ack =
  | { ok: true; data: unknown }
  | { ok: false; error: { status: number; message: string } };

/**
 * Registers one socket event with the same safety steps every time:
 * rate limit -> validate the payload -> run the handler -> answer through the ack callback.
 * A handler can throw AppError; anything else is logged and the client gets a generic error.
 */
export const onEvent = <T>(
  socket: Socket,
  event: string,
  schema: z.ZodType<T>,
  limit: { max: number; windowMs: number },
  handler: (user: SocketUser, payload: T) => Promise<unknown>
) => {
  socket.on(event, async (first?: unknown, second?: unknown) => {
    // An event with no payload (public:join, public:leave) is sent as emit(event, ack):
    // the callback then arrives as the FIRST argument, so look for it in both places.
    const [raw, ack] = typeof first === "function" ? [undefined, first] : [first, second];
    const reply = (res: Ack) => {
      if (typeof ack === "function") (ack as (r: Ack) => void)(res);
    };
    const user = getSocketUser(socket);

    if (!socketLimiter.allow(`${event}:${user.userId}`, limit.max, limit.windowMs)) {
      return reply({ ok: false, error: { status: 429, message: "You are sending too fast" } });
    }

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return reply({ ok: false, error: { status: 400, message: parsed.error.issues[0].message } });
    }

    try {
      reply({ ok: true, data: await handler(user, parsed.data) });
    } catch (e) {
      if (e instanceof AppError) {
        return reply({ ok: false, error: { status: e.statusCode, message: e.message } });
      }
      console.error(`[chat] ${event} failed`, e);
      reply({ ok: false, error: { status: 500, message: "Something went wrong" } });
    }
  });
};
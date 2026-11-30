import { z } from "zod";
import type { Request, Response, NextFunction } from "express";
import { AppError } from "../error/AppError.js";

const idRegex = /^[A-Za-z0-9_-]{8,64}$/;

export const userIdSchema = z.string().regex(idRegex, "Invalid user id");
const clientMsgId = z.string().regex(idRegex, "Invalid clientMsgId"); // the client sends a fresh uuid per message

// Removes control characters (keeps newline and tab), then trims and length-checks.
// Message text is stored as typed: the FRONTEND must always render it as plain text, never as HTML.
const cleanText = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""))
    .pipe(z.string().trim().min(1, "Message is empty").max(max, `Message is longer than ${max} characters`));

// "this message is about my ride / my lost item / my project": sent when messaging from a card
const refSchema = z
  .object({
    type: z.enum(["CARPOOL", "LOST_FOUND", "PROJECT"]),
    id: z.string().regex(idRegex, "Invalid reference id"),
    title: z.string().trim().min(1).max(100),
  })
  .optional();

// ---------- socket payloads ----------

export const dmSendSchema = z.object({
  toUserId: userIdSchema,
  text: cleanText(2000),
  clientMsgId,
  ref: refSchema,
});
export const dmReadSchema = z.object({ withUserId: userIdSchema });
export const publicSendSchema = z.object({ text: cleanText(500), clientMsgId });

// ---------- REST ----------

export const userIdParamSchema = z.object({ userId: userIdSchema });

export const listConversationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  before: z.coerce.date().optional(), // lastMessageAt of the last conversation you already have
});

export const dmHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  cursor: z.string().trim().min(1).max(40).optional(), // older messages
  since: z.coerce.date().optional(), // catch-up after a reconnect: messages from this time on, oldest first
});

export const publicQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().min(1).max(40).optional(),
});

export const createReportSchema = z.object({
  scope: z.enum(["DM", "PUBLIC"]),
  targetUserId: userIdSchema,
  messageId: z.string().regex(idRegex, "Invalid message id").optional(),
  reason: z.string().trim().min(3).max(300),
});

export type DmSendInput = z.infer<typeof dmSendSchema>;
export type DmReadInput = z.infer<typeof dmReadSchema>;
export type PublicSendInput = z.infer<typeof publicSendSchema>;
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
export type DmHistoryQuery = z.infer<typeof dmHistoryQuerySchema>;
export type PublicQuery = z.infer<typeof publicQuerySchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type UserIdParam = z.infer<typeof userIdParamSchema>;

// ---------- Express middleware ----------

type Source = "body" | "query" | "params";

// Validated data goes to res.locals.valid, not back into req (req.query is read-only in Express 5).
export const validate =
  (schema: z.ZodType, source: Source = "body") =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse({ ...req[source] });
    if (!parsed.success) {
      const messages = parsed.error.issues.map((i) => i.message).join(", ");
      return next(new AppError(`Validation error: ${messages}`, 400));
    }
    res.locals.valid = { ...res.locals.valid, [source]: parsed.data };
    next();
  };

export const getValid = <T>(res: Response, source: Source): T => res.locals.valid?.[source] as T;
import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/chat.validator.js";
import type { ListConversationsQuery } from "../validator/chat.validator.js";
import { listConversationsService } from "../services/listConversations.service.js";

export const listConversationsController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const result = await listConversationsService(userId, getValid<ListConversationsQuery>(res, "query"));
  return res.status(200).json({ success: true, data: result.items, nextCursor: result.nextCursor });
});
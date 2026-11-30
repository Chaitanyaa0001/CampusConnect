import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/chat.validator.js";
import type { DmHistoryQuery, UserIdParam } from "../validator/chat.validator.js";
import { getDmHistoryService } from "../services/getDmHistory.service.js";

export const getDmHistoryController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const { userId: otherId } = getValid<UserIdParam>(res, "params");
  const result = await getDmHistoryService(userId, otherId, getValid<DmHistoryQuery>(res, "query"));
  return res.status(200).json({ success: true, data: result.items, nextCursor: result.nextCursor });
});
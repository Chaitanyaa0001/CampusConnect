import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/chat.validator.js";
import type { UserIdParam } from "../validator/chat.validator.js";
import { unblockUserService } from "../services/blockService.service.js";

export const unblockUserController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const { userId: targetId } = getValid<UserIdParam>(res, "params");
  await unblockUserService(userId, targetId);
  return res.status(200).json({ success: true, message: "User unblocked" });
});
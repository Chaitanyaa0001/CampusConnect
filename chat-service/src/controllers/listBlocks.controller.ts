import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { listBlocksService } from "../services/blockService.service.js";

export const listBlocksController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  return res.status(200).json({ success: true, data: await listBlocksService(userId) });
});
import { Request, Response } from "express";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/chat.validator.js";
import type { PublicQuery } from "../validator/chat.validator.js";
import { listPublicService } from "../services/listPublic.service.js";

export const listPublicController = catchAsync(async (_req: Request, res: Response) => {
  const result = await listPublicService(getValid<PublicQuery>(res, "query"));
  return res.status(200).json({ success: true, data: result.items, nextCursor: result.nextCursor });
});
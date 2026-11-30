import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/chat.validator.js";
import type { CreateReportInput } from "../validator/chat.validator.js";
import { createReportService } from "../services/report.service.js";

export const createReportController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  await createReportService(userId, getValid<CreateReportInput>(res, "body"));
  return res.status(201).json({ success: true, message: "Report received" });
});
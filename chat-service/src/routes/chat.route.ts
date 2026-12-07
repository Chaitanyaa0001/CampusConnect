import { Router } from "express";
import { authenticate } from "auth-sdk";
import {
  createReportSchema,
  dmHistoryQuerySchema,
  listConversationsQuerySchema,
  publicQuerySchema,
  userIdParamSchema,
  validate,
} from "../validator/chat.validator.js";
import { readLimiter, reportLimiter } from "../middleware/rate.limit.js";
import { listConversationsController } from "../controllers/listConversations.controller.js";
import { getDmHistoryController } from "../controllers/getDmHistory.controller.js";
import { listPublicController } from "../controllers/listPublic.controller.js";
import { listBlocksController } from "../controllers/listBlocks.controller.js";
import { blockUserController } from "../controllers/blockUser.controller.js";
import { unblockUserController } from "../controllers/unblockUser.controller.js";
import { createReportController } from "../controllers/createReport.controller.js";

// REST is for READING history and for moderation. Sending and live updates go over the socket.
const router = Router();

router.use(authenticate); // every route needs a logged-in user

router.get("/conversations", readLimiter, validate(listConversationsQuerySchema, "query"), listConversationsController);

router.get(
  "/dm/:userId/messages",
  readLimiter,
  validate(userIdParamSchema, "params"),
  validate(dmHistoryQuerySchema, "query"),
  getDmHistoryController
);

router.get("/public/messages", readLimiter, validate(publicQuerySchema, "query"), listPublicController);

router.get("/blocks", readLimiter, listBlocksController);
router.post("/blocks/:userId", readLimiter, validate(userIdParamSchema, "params"), blockUserController);
router.delete("/blocks/:userId", readLimiter, validate(userIdParamSchema, "params"), unblockUserController);

router.post("/reports", reportLimiter, validate(createReportSchema, "body"), createReportController);

export default router;
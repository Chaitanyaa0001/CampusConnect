import { Express, Router } from "express";
import {refreshTokenController} from "../controllers/refreshToken.controller.js";
import { refreshLimiter } from "../middleware/rateLimit.js";

const router  = Router();

router.post("/refresh", refreshLimiter, refreshTokenController);

export default router;

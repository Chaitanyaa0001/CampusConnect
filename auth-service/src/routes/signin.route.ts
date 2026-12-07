import { Router } from "express";
import { signinController } from "../controllers/SignIn.controller.js";
import { signinSchema, validateSchema } from "../validator/auth.vaidator.js";
import { authLimiter } from "../middleware/rateLimit.js";

const router = Router();

router.post("/signin", authLimiter, validateSchema(signinSchema), signinController);

export default router;
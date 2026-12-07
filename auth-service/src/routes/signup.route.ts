import { Express, Router } from "express";
import { signupController } from "../controllers/Signup.controller.js";
import { signupSchema } from "../validator/auth.vaidator.js";
import { authLimiter } from "../middleware/rateLimit.js";
import { validateSchema} from "..//validator/auth.vaidator.js";

const router  = Router();
router.post("/signup", authLimiter, validateSchema(signupSchema), signupController);
export default router;
    


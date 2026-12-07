    import { Express,Router } from "express";

    import { resendSchema ,validateSchema } from "../validator/auth.vaidator.js";
    import { authLimiter } from "../middleware/rateLimit.js";
    import { resendVerificationController } from "../controllers/resendVerification.controller.js";
    const router =  Router();

    router.post("/resend-verification", authLimiter,validateSchema(resendSchema), resendVerificationController);

    export default router;
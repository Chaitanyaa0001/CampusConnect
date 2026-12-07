import { Router } from "express";

import signupRoute from "./signup.route.js";
import signinRoute from "./signin.route.js";
import logoutRoute from "./logout.route.js";
import refreshRoute from "./refresh.route.js";
import verifyEmailRoute from "./verifyEmailController.route.js";
import resendVerificationRoute from "./resend-verification.route.js";

const router = Router();

router.use(signupRoute);
router.use(signinRoute);
router.use(logoutRoute);
router.use(refreshRoute);
router.use(verifyEmailRoute);
router.use(resendVerificationRoute);

export default router;
import { Router } from "express";
import { getJWKS } from "../controllers/jwks.controller.js";
import { JWKS } from "../config/jwks.js";

const router = Router();

router.get("/", (_req, res) => {
  res.set("Cache-Control", "public, max-age=3600");
  res.json(JWKS);
});

export default router;
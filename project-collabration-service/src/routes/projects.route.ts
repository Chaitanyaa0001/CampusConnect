import { Router } from "express";
import { authenticate } from "auth-sdk";
import {
  createProjectSchema,
  idParamSchema,
  listProjectsQuerySchema,
  myProjectsQuerySchema,
  validate,
} from "../validator/validator.js";
import { createProjectLimiter } from "../middleware/ratelimit.js";
import {
  createProjectController,
  deleteProjectController,
  getMyProjectsController,
  getProjectByIdController,
  listProjectsController,
} from "../controllers/projects.controller.js";

const router = Router();

router.use(authenticate); // every project route needs a logged-in user

router.post("/", createProjectLimiter, validate(createProjectSchema, "body"), createProjectController);
router.get("/", validate(listProjectsQuerySchema, "query"), listProjectsController);

// "/me" MUST stay above "/:id", otherwise "me" would be read as a project id
router.get("/me", validate(myProjectsQuerySchema, "query"), getMyProjectsController);

router.get("/:id", validate(idParamSchema, "params"), getProjectByIdController);
router.delete("/:id", validate(idParamSchema, "params"), deleteProjectController);

export default router;

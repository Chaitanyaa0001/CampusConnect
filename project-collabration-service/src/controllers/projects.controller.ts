import { Request, Response } from "express";
import { requireUser } from "auth-sdk";
import { catchAsync } from "../error/tryCatchAsync.js";
import { getValid } from "../validator/validator.js";
import type { CreateProjectInput, IdParam, ListProjectsQuery, MyProjectsQuery } from "../validator/validator.js";
import { createProjectService } from "../services/postProject.service.js";
import { deleteProjectService } from "../services/deleteProject.service.js";
import { listMyProjectsService, listProjectsService } from "../services/getAllProjects.service.js";
import { getProjectByIdService } from "../services/getProjectbyId.service.js";

// userId always comes from the verified token, never from the body.
export const createProjectController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const project = await createProjectService(getValid<CreateProjectInput>(res, "body"), userId);
  return res.status(201).json({ success: true, message: "Project created successfully", data: project });
});

export const listProjectsController = catchAsync(async (_req: Request, res: Response) => {
  const result = await listProjectsService(getValid<ListProjectsQuery>(res, "query"));
  return res.status(200).json({ success: true, data: result });
});

export const getMyProjectsController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const { page, limit } = getValid<MyProjectsQuery>(res, "query");
  const result = await listMyProjectsService(userId, page, limit);
  return res.status(200).json({ success: true, data: result });
});

export const getProjectByIdController = catchAsync(async (_req: Request, res: Response) => {
  const { id } = getValid<IdParam>(res, "params");
  return res.status(200).json({ success: true, data: await getProjectByIdService(id) });
});

export const deleteProjectController = catchAsync(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const { id } = getValid<IdParam>(res, "params");
  await deleteProjectService(id, userId);
  return res.status(200).json({ success: true, message: "Project deleted successfully" });
});

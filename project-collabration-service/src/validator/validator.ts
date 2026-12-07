import { z } from "zod";
import type { Request, Response, NextFunction } from "express";
import { AppError } from "../error/AppError.js";

// ---------- schemas ----------

const STATUSES = ["IDEA_VALIDATION", "BUILDING_MVP", "COMPLETED"] as const;

// a list of short tags ("react", "figma"): trimmed, no empty entries, no duplicates
const tagList = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .default([])
  .transform((tags) => [...new Set(tags)]);

export const createProjectSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(STATUSES).default("IDEA_VALIDATION"),
    isOpen: z.boolean().default(true),
    teamSize: z.number().int().min(1).max(50).default(1),
    membersNeeded: z.number().int().min(0).max(50).default(0),
    techStack: tagList,
    requiredSkills: tagList,
  });
// unknown keys (userId, id, createdAt...) are stripped: a client cannot set them

const optionalText = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((v) => v || undefined); // "" counts as not given

export const listProjectsQuerySchema = z.object({
  search: optionalText,
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const myProjectsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const idParamSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{10,40}$/i, "Invalid project id"),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;
export type MyProjectsQuery = z.infer<typeof myProjectsQuerySchema>;
export type IdParam = z.infer<typeof idParamSchema>;

// ---------- middleware ----------

type Source = "body" | "query" | "params";

// Validated data goes to res.locals.valid, NOT back into req.query: in Express 5 req.query is
// read-only, so assigning to it throws.
export const validate =
  (schema: z.ZodType, source: Source = "body") =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req[source] ?? {});
    if (!parsed.success) {
      const messages = parsed.error.issues.map((i) => `${i.path.join(".") || source}: ${i.message}`).join(", ");
      return next(new AppError(`Validation error: ${messages}`, 400));
    }
    res.locals.valid = { ...res.locals.valid, [source]: parsed.data };
    next();
  };

export const getValid = <T>(res: Response, source: Source): T => res.locals.valid?.[source] as T;

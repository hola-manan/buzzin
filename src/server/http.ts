import type { Request } from "express";
import type { z } from "zod";
import { HttpError } from "./store.js";

/** Parse a request body with Zod; 400 with readable issues on failure. */
export const body = <T extends z.ZodType>(schema: T, req: Request): z.infer<T> => {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
};

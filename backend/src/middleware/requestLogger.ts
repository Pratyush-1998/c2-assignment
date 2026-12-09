import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { getSafePath } from "../utils/safePath.js";

// Logs one line per request, e.g.:  GET /api/documents/hr-001 -> 404 (team: finance)
//
// SECURITY: we log only the method, path, status and team name. We never log
// headers (the API key lives there), the query string, the request body, or the response body
// (it may contain restricted document content).
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  if (env.nodeEnv === "test") {
    next();
    return;
  }

  const path = getSafePath(req);

  res.on("finish", () => {
    const team = req.auth?.team ?? "anonymous";
    logger.info(`${req.method} ${path} -> ${res.statusCode} (team: ${team})`);
  });

  next();
}

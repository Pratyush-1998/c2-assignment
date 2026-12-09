import type { Request, Response } from "express";
import { getHealthStatus } from "../services/health.service.js";

// Controllers take the HTTP request, call a service, and send the response.
// Keep them thin: no business logic here.

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json(getHealthStatus());
}

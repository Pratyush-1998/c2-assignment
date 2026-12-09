import { Router } from "express";
import { getHealth } from "../controllers/health.controller.js";

// Routes only map "METHOD + URL" to a controller function.

export const healthRouter = Router();

healthRouter.get("/", getHealth);

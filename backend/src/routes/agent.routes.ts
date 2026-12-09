import { Router } from "express";
import { askAgent } from "../controllers/agent.controller.js";

// Mounted behind the authenticate middleware (see routes/index.ts).

export const agentRouter = Router();

agentRouter.post("/ask", askAgent);

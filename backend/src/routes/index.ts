import { Router } from "express";
import { auditRequests } from "../middleware/auditLogger.js";
import { authenticate } from "../middleware/authenticate.js";
import { agentRouter } from "./agent.routes.js";
import { authRouter } from "./auth.routes.js";
import { documentRouter } from "./document.routes.js";
import { healthRouter } from "./health.routes.js";
import { ragRouter } from "./rag.routes.js";

// Every feature router is registered here. Final URLs are prefixed with /api.
// Example: GET /api/health

export const apiRouter = Router();

// Public: no API key needed (used by monitoring and Docker health checks).
apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);

// Protected: `authenticate` runs first, so a request without a valid key never reaches the router.
// Rule for new routes: anything that returns company data goes behind `authenticate`.
// `auditRequests` comes first so that refused requests (wrong key) are written to the audit log too.
apiRouter.use("/documents", auditRequests, authenticate, documentRouter);
apiRouter.use("/rag", auditRequests, authenticate, ragRouter);
apiRouter.use("/agent", auditRequests, authenticate, agentRouter);

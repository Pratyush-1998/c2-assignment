import express, { Router } from "express";
import { ask } from "../controllers/ask.controller.js";
import { auditRequests } from "../middleware/auditLogger.js";
import { authenticate } from "../middleware/authenticate.js";
import { askErrorHandler } from "../middleware/errorHandler.js";
import { createRateLimiters, defaultAskRateLimits, type AskRateLimits } from "../middleware/rateLimit.js";

// POST /ask  (mounted in app.ts, BEFORE the global JSON parser).
//
// The order of the steps below is the security design. Each step runs only if the one before passed:
//   0. auditRequests       writes the audit log entry when the response is sent (refused requests too)
//   1. authFailureLimiter  stops key guessing (counts wrong keys per IP address)
//   2. authenticate        API key -> team (401 otherwise); the body has not even been read yet
//   3. questionLimiter     slow-endpoint protection (counted per team)
//   4. express.json        parses the body, with a small size limit (a question is at most 500 characters)
//   5. ask                 validates the question and calls the LangGraph agent
//   6. askErrorHandler     any error -> { success: false, error }, never a stack trace
//
// A function (not a shared constant), so every app gets its own fresh rate-limit counters.

const MAX_BODY_SIZE = "4kb";

export function createAskRouter(limits: AskRateLimits = defaultAskRateLimits): Router {
  const { authFailureLimiter, questionLimiter } = createRateLimiters(limits);
  const router = Router();

  router.use(auditRequests, authFailureLimiter, authenticate, questionLimiter, express.json({ limit: MAX_BODY_SIZE }));
  router.post("/", ask);
  router.use(askErrorHandler);

  return router;
}

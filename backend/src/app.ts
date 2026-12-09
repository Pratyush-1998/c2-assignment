import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import type { AskRateLimits } from "./middleware/rateLimit.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { createAskRouter } from "./routes/ask.routes.js";
import { apiRouter } from "./routes/index.js";

// Builds the Express app but does NOT start listening.
// Keeping this separate from server.ts lets our tests use the app directly.

// `askRateLimits` is only for tests (small limits); normally the limits come from the environment.
export function createApp(options: { askRateLimits?: AskRateLimits } = {}) {
  const app = express();

  app.use(helmet()); // safe default security headers
  app.use(cors({ origin: env.corsOrigin })); // only allow our frontend
  app.use(requestLogger); // safe one-line request log (no keys, bodies or content)

  // POST /ask has its own pipeline (auth + rate limits BEFORE it parses the body), so it comes
  // before the global JSON parser below.
  app.use("/ask", createAskRouter(options.askRateLimits));

  app.use(express.json({ limit: "1mb" })); // parse JSON request bodies
  app.use("/api", apiRouter);

  // These two must stay LAST.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

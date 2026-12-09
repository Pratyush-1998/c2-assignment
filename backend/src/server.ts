import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";

// Entry point: creates the app and starts listening on PORT.

const app = createApp();

app.listen(env.port, () => {
  logger.info(`Backend running on http://localhost:${env.port} (${env.nodeEnv})`);
});

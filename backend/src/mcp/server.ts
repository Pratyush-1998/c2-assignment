// ORDER MATTERS in these first two imports (do not let a formatter re-sort them):
//   1. stdioSafety: moves console.log to stderr before anything can print to stdout
//   2. loadEnv:     loads backend/.env before the config module reads process.env
import "./stdioSafety.js";
import "./loadEnv.js";

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getRagServices } from "../services/rag/index.js";
import { recordAudit } from "../utils/auditLog.js";
import { logger } from "../utils/logger.js";
import { createKnowledgeMcpServer } from "./knowledgeMcpServer.js";
import { authenticateMcpClient } from "./mcpAuth.js";

// ENTRY POINT of the MCP server (stdio). Claude Desktop starts this file as a child process and
// talks to it through stdin/stdout. Run it with:   npm run mcp   (or: node dist/mcp/server.js)

async function main(): Promise<void> {
  // Who is calling? Decided ONCE, from the API key in MCP_API_KEY. If the key is missing or wrong,
  // we refuse to start (fail closed). The key itself is never printed.
  let team;
  try {
    team = authenticateMcpClient();
  } catch (error) {
    recordAudit({ team: "anonymous", action: "mcp_start", outcome: "denied", channel: "mcp", detail: "missing or invalid MCP_API_KEY" });
    throw error;
  }

  const server = createKnowledgeMcpServer({ team, services: getRagServices() });
  await server.connect(new StdioServerTransport());

  logger.info(`[mcp] Secure Knowledge Assistant MCP server ready (team: ${team})`);

  // When Claude Desktop closes the connection (stdin ends), shut down.
  process.stdin.on("close", () => process.exit(0));
}

main().catch((error: unknown) => {
  // Short message only: no stack trace, nothing from the environment.
  logger.error(`[mcp] Failed to start: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exit(1);
});

import { env } from "../config/env.js";
import type { Team } from "../config/teams.js";
import { findTeamByApiKey } from "../services/apiKey.service.js";

// AUTHENTICATION for the MCP server.
//
// A stdio MCP server is started by ONE user's Claude Desktop, so there is one identity per
// process. That identity comes from an API key in the MCP_API_KEY environment variable (set in the
// Claude Desktop config). The key is checked with the SAME function as the REST API
// (findTeamByApiKey), and the team it belongs to is the only team this server will ever act for.
//
// The team is NEVER taken from tool arguments or from anything the AI model writes.
// The error message names the variable, never the key.

export function authenticateMcpClient(apiKey: string = env.mcpApiKey): Team {
  const team = apiKey ? findTeamByApiKey(apiKey) : null;

  if (!team) {
    throw new Error("MCP_API_KEY is missing or is not a valid team API key. The MCP server cannot start.");
  }
  return team;
}

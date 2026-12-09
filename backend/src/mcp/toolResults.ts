import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Team } from "../config/teams.js";
import { recordAudit, type AuditOutcome } from "../utils/auditLog.js";
import { describeError, HttpError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { markToolCallAudited } from "./toolAudit.js";

// Shared helpers for the three tools: build the result, handle errors, and write the audit entry.

// What a tool's work function returns.
export type ToolOutput =
  | { kind: "ok"; data: unknown; count: number } // count = number of results (0 counts as "not found" in the audit log)
  | { kind: "not_found"; message: string };

const SERVICE_DOWN_MESSAGE = "The knowledge service is temporarily unavailable. Please try again later.";
const FAILED_MESSAGE = "The request could not be completed.";

function textResult(text: string, isError: boolean): CallToolResult {
  return { content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) };
}

// Runs one tool call.
//   - success -> the data as pretty JSON text
//   - "not found" -> an error result with the given message (always the SAME message, see catalog.service.ts)
//   - any failure -> a short generic error. Details go to the log, never to the AI model.
//
// AUDIT RULE: every call writes exactly one audit entry (see utils/auditLog.ts): tool name, team,
// the sanitized `query` text, and the outcome. Never API keys, results or document content.
// `query` is what the caller asked for (the search text, the document id and section, the filters).
export async function runTool(
  tool: string,
  team: Team,
  query: string | undefined,
  work: () => Promise<ToolOutput>,
): Promise<CallToolResult> {
  const audit = (outcome: AuditOutcome) => {
    markToolCallAudited();
    recordAudit({ team, action: tool, query, outcome, channel: "mcp" });
  };

  try {
    const output = await work();

    if (output.kind === "not_found") {
      audit("not_found");
      return textResult(output.message, true);
    }

    audit(output.count === 0 ? "not_found" : "success");
    return textResult(JSON.stringify(output.data, null, 2), false);
  } catch (error) {
    // HttpError 503 = a backing service (Ollama, ChromaDB) is down. Everything else is unexpected.
    const unavailable = error instanceof HttpError && error.status === 503;
    audit("error");
    logger.error(`[mcp] tool=${tool} team=${team} failed (${describeError(error)})`);
    return textResult(unavailable ? SERVICE_DOWN_MESSAGE : FAILED_MESSAGE, true);
  }
}

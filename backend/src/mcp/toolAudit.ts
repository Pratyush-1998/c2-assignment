import { AsyncLocalStorage } from "node:async_hooks";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import type { Team } from "../config/teams.js";
import { recordAudit } from "../utils/auditLog.js";

// AUDITING TOOL CALLS THAT NEVER REACH A TOOL.
//
// runTool() (toolResults.ts) writes the audit entry for every call that runs a tool. But the MCP SDK
// checks the arguments BEFORE it calls our code. A call such as list_sources {"team": "hr"} (someone
// trying to choose a team), a call with missing arguments, or a call to a tool that does not exist
// is refused by the SDK, so runTool() never sees it. Those refusals are exactly what an audit trail
// should show, so we wrap the SDK's "tools/call" handler: if the call finished without runTool()
// having written an entry, we write one here with outcome "error".
//
// How we know whether runTool() ran for THIS call: each call runs inside its own AsyncLocalStorage
// context (a per-call notepad that follows the call across `await`s), and runTool() ticks it.

const callContext = new AsyncLocalStorage<{ audited: boolean }>();

// Called by runTool() once it has written the audit entry for the current call.
export function markToolCallAudited(): void {
  const context = callContext.getStore();
  if (context) context.audited = true;
}

// Must be called BEFORE any tool is registered (the SDK installs its handler on the first registerTool).
export function auditRejectedToolCalls(server: McpServer, team: Team): void {
  const lowLevel = server.server;
  const original = lowLevel.setRequestHandler.bind(lowLevel) as (schema: unknown, handler: unknown) => void;

  lowLevel.setRequestHandler = ((schema: unknown, handler: (request: unknown, extra: unknown) => Promise<unknown>) => {
    if (schema !== CallToolRequestSchema) {
      original(schema, handler);
      return;
    }

    original(schema, async (request: { params?: { name?: unknown } }, extra: unknown) => {
      const context = { audited: false };
      try {
        return await callContext.run(context, () => handler(request, extra));
      } finally {
        if (!context.audited) {
          const name = request.params?.name;
          // Only the tool NAME is logged: the arguments were rejected, so they are not trusted or stored.
          recordAudit({
            team,
            action: typeof name === "string" ? name : "unknown_tool",
            outcome: "error",
            channel: "mcp",
            detail: "rejected before the tool ran (unknown tool or invalid arguments)",
          });
        }
      }
    });
  }) as typeof lowLevel.setRequestHandler;
}

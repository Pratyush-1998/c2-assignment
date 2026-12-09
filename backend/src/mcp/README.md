# mcp/

The **Model Context Protocol (MCP) server**. MCP is a standard way to give an AI app (like Claude Desktop)
safe, controlled "tools". This server offers exactly three read-only tools over stdio:
`search_knowledge`, `get_document_section` and `list_sources`.
See the "MCP server" section of the root `README.md` for setup, security rules and example calls.

| File | Job |
|---|---|
| `server.ts` | Entry point (`node dist/mcp/server.js`): authenticates, builds the server, connects stdio |
| `stdioSafety.ts` | Sends `console.log` to stderr (stdout is only for protocol messages). Must be imported first |
| `loadEnv.ts` | Loads `backend/.env` by file location (Claude Desktop starts us from another folder). Imported second |
| `mcpAuth.ts` | `MCP_API_KEY` -> team, using the same check as the REST API. No valid key = no start |
| `knowledgeMcpServer.ts` | Defines the three tools and connects them to `RetrievalService` and `CatalogService` |
| `toolResults.ts` | Builds tool results, maps errors to generic messages, writes the audit entry for each call |
| `toolAudit.ts` | Writes an audit entry for calls the SDK refuses before a tool runs (a `team` argument, bad arguments, unknown tool) |

Rules for changing this folder: never add a team (or identity) parameter to a tool, never log API keys or document content (the audit log gets only the sanitized query),
never print to stdout, and keep authorization in the services, not here.

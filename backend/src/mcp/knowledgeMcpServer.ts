import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MIN_SIMILARITY, SEARCH_TOP_K } from "../agents/agentConfig.js";
import type { Team } from "../config/teams.js";
import type { RagServices } from "../services/rag/index.js";
import { auditRejectedToolCalls } from "./toolAudit.js";
import { runTool } from "./toolResults.js";

// THE MCP SERVER: exactly three tools, all connected to the existing RAG services.
//
//   search_knowledge     -> RetrievalService  (semantic search + rerank)
//   get_document_section -> CatalogService    (one section, by document id and section name)
//   list_sources         -> CatalogService    (which documents can I read?)
//
// SECURITY RULES (read before changing anything in this file):
//   1. `team` is a parameter of createKnowledgeMcpServer(), set ONCE by the entry file from the
//      authenticated API key. It is captured by the handlers below. It is NOT in any tool's
//      input schema, so the AI model has nowhere to put a team, and `z.strictObject` rejects any
//      extra argument such as {"team": "hr"}.
//   2. Authorization is done by the services (team filter inside ChromaDB + an access re-check),
//      never by the model and never in this file.
//   3. Tools only READ. There is no tool that writes, uploads or deletes.

const MAX_QUERY_LENGTH = 500; // same limit as POST /api/rag/search

// One fixed message for every "not found" reason: no such document, a document your team may not
// read, or no such section. Never add the reason or the document id to it.
export const SECTION_NOT_FOUND_MESSAGE = "Section not found. Use list_sources to see the documents and sections you can access.";

export interface KnowledgeMcpOptions {
  team: Team; // from the authenticated API key (see mcpAuth.ts)
  services: Pick<RagServices, "retrieval" | "catalog">;
}

const SERVER_INSTRUCTIONS = [
  "Secure Knowledge Assistant: read-only access to company documents.",
  "You can only see documents the signed-in team is allowed to read. This is decided by the server from the API key; there is no way to choose or change the team.",
  "Use list_sources to see what exists, search_knowledge to find relevant sections, and get_document_section to read one section in full.",
  "Answer only from tool results, and cite the document name, section and version.",
  'If the tools return nothing relevant, say "I don\'t know based on the available knowledge sources."',
].join(" ");

export function createKnowledgeMcpServer({ team, services }: KnowledgeMcpOptions): McpServer {
  const server = new McpServer({ name: "secure-knowledge-assistant", version: "0.1.0" }, { instructions: SERVER_INSTRUCTIONS });
  auditRejectedToolCalls(server, team); // audit log entries for calls the SDK refuses (must come before registerTool)

  // ---- Tool 1: search_knowledge ----
  server.registerTool(
    "search_knowledge",
    {
      title: "Search knowledge",
      description:
        "Search the company documents you are allowed to read and return the best matching sections with citations (document name, section, version). Returns an empty list if nothing relevant is found.",
      inputSchema: z.strictObject({
        query: z.string().trim().min(1).max(MAX_QUERY_LENGTH).describe("What to look for, in plain language"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ query }) =>
      runTool("search_knowledge", team, query, async () => {
        const hits = await services.retrieval.retrieve({ team, query, topK: SEARCH_TOP_K });

        // Same rough relevance floor as the AI agent: unrelated sections are not "matches".
        const results = hits
          .filter((hit) => hit.similarity >= MIN_SIMILARITY)
          .map((hit) => ({
            documentId: hit.documentId,
            documentName: hit.documentName,
            section: hit.section,
            version: hit.version,
            lastUpdated: hit.lastUpdated,
            citation: formatCitation(hit.documentName, hit.section, hit.version),
            relevance: Math.round(hit.score * 100) / 100,
            content: hit.text,
          }));

        const data =
          results.length > 0
            ? { results }
            : { results, message: "No relevant sections were found in the sources you can access." };
        return { kind: "ok", data, count: results.length };
      }),
  );

  // ---- Tool 2: get_document_section ----
  server.registerTool(
    "get_document_section",
    {
      title: "Get document section",
      description:
        "Return the full text of one section of one document you are allowed to read. Use the documentId and section names from list_sources or search_knowledge. A missing document, a document you may not read, and a missing section all return the same 'Section not found' error.",
      inputSchema: z.strictObject({
        documentId: z.string().trim().min(1).max(100).describe("Document id, e.g. hr-leave-policy"),
        section: z.string().trim().min(1).max(200).describe('Section name, e.g. "Section 2.1 - Annual Leave" (short form "Section 2.1" also works)'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ documentId, section }) =>
      runTool("get_document_section", team, `${documentId} / ${section}`, async () => {
        const found = await services.catalog.getSection(team, documentId, section);
        if (!found) return { kind: "not_found", message: SECTION_NOT_FOUND_MESSAGE };

        return {
          kind: "ok",
          count: 1,
          data: {
            documentId: found.documentId,
            documentName: found.documentName,
            section: found.section,
            version: found.version,
            lastUpdated: found.lastUpdated,
            citation: formatCitation(found.documentName, found.section, found.version),
            truncated: found.truncated,
            content: found.text,
          },
        };
      }),
  );

  // ---- Tool 3: list_sources ----
  server.registerTool(
    "list_sources",
    {
      title: "List sources",
      description:
        "List the documents you are allowed to read, with their sections. Optional filters only narrow the list: they can never show more than you are allowed to read.",
      inputSchema: z.strictObject({
        visibility: z
          .enum(["public", "team"])
          .optional()
          .describe('"public" = company-wide documents, "team" = documents owned by your own team'),
        nameContains: z.string().trim().min(1).max(100).optional().describe("Only documents whose name contains this text"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ visibility, nameContains }) =>
      runTool("list_sources", team, describeFilters(visibility, nameContains), async () => {
        const sources = await services.catalog.listSources(team, { visibility, nameContains });
        return { kind: "ok", data: { count: sources.length, sources }, count: sources.length };
      }),
  );

  return server;
}

// The list_sources filters as text for the audit log, e.g. "visibility=team nameContains=policy".
function describeFilters(visibility: string | undefined, nameContains: string | undefined): string | undefined {
  const parts = [visibility && `visibility=${visibility}`, nameContains && `nameContains=${nameContains}`].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function formatCitation(documentName: string, section: string, version: string): string {
  return `${documentName}, ${section}, version ${version}`;
}

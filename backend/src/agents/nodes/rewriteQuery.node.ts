import type { LlmClient } from "../../services/llm.service.js";
import { MAX_SEARCH_QUERY_LENGTH } from "../agentConfig.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";
import { REWRITE_SYSTEM, rewriteUserPrompt } from "../prompts.js";

// NODE 5: rewriteQuery
// The first search was weak, so ask the model for a better search query (different wording,
// formal terms) and search again. The employee's words are never changed in the state; only
// `searchQuery` is.
//
// `rewriteCount` goes up by one each time this node runs. The conditional edge that sends the
// graph here (routeAfterRelevanceCheck) refuses to do so a second time.
//
// The new query is plain text that only goes to the search. The team filter still applies to it.
export function createRewriteQueryNode(llm: LlmClient) {
  return async (state: AgentStateType): Promise<AgentUpdate> => {
    const reply = await llm.complete({ system: REWRITE_SYSTEM, user: rewriteUserPrompt(state.question) });

    return {
      searchQuery: cleanQuery(reply) || state.question, // empty reply: search with the original
      rewriteCount: state.rewriteCount + 1,
      steps: ["rewriteQuery"],
    };
  };
}

// First non-empty line, without quotes or a "Search query:" label, limited in length.
function cleanQuery(reply: string): string {
  const firstLine = reply.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
  return firstLine
    .replace(/^\s*(search query|query)\s*:\s*/i, "")
    .replace(/["'`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

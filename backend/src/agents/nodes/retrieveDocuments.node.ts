import type { RetrievalService } from "../../services/rag/retrieval.service.js";
import { SEARCH_TOP_K } from "../agentConfig.js";
import { requireTeam, type AgentStateType, type AgentUpdate } from "../agentState.js";

// NODE 3: retrieve
// Searches the documents with the existing RetrievalService.
//
// SECURITY: the team comes from the state (set by getTeamContext), never from the model. The
// RetrievalService filters by team inside the vector database, so restricted text is never returned,
// and everything later nodes (and the model) can see is already authorized.
//
// This node runs again after a rewrite, and then replaces the earlier results.
export function createRetrieveNode(retrieval: Pick<RetrievalService, "retrieve">) {
  return async (state: AgentStateType): Promise<AgentUpdate> => {
    const team = requireTeam(state);
    const retrievedChunks = await retrieval.retrieve({ team, query: state.searchQuery, topK: SEARCH_TOP_K });

    return { retrievedChunks, steps: ["retrieve"] };
  };
}

import type { Team } from "../../config/teams.js";
import { logger } from "../../utils/logger.js";
import { canTeamAccessChunk } from "../access.service.js";
import type { EmbeddingService } from "./embedding.service.js";
import type { RetrievedChunk } from "./ragTypes.js";
import { rerank } from "./reranker.js";
import type { VectorStore } from "./vectorStore.service.js";

// RETRIEVAL: question in, cited chunks out. Authorization is enforced HERE, in the retrieval
// layer, long before any language model sees anything.
//
//   1. embed the question
//   2. search ChromaDB WITH the team filter  (restricted chunks are never returned)
//   3. re-check every hit against the access rule (second, independent safety net)
//   4. rerank the allowed candidates and keep the best `topK`
//
// An LLM must only ever be given what this function returns. We never fetch restricted content
// and ask the model to hide it.

export const DEFAULT_TOP_K = 5;
const CANDIDATE_MULTIPLIER = 4; // fetch 4x more candidates than we return, so reranking has choices
const MAX_CANDIDATES = 50;

export interface RetrievalRequest {
  team: Team; // MUST come from the authenticated API key, never from user input
  query: string;
  topK?: number;
}

export class RetrievalService {
  private readonly embeddings: EmbeddingService;
  private readonly vectorStore: VectorStore;

  constructor(embeddings: EmbeddingService, vectorStore: VectorStore) {
    this.embeddings = embeddings;
    this.vectorStore = vectorStore;
  }

  async retrieve({ team, query, topK = DEFAULT_TOP_K }: RetrievalRequest): Promise<RetrievedChunk[]> {
    const queryEmbedding = await this.embeddings.embedQuery(query);

    const candidateCount = Math.min(topK * CANDIDATE_MULTIPLIER, MAX_CANDIDATES);
    const candidates = await this.vectorStore.searchForTeam(queryEmbedding, team, candidateCount);

    // Safety net: the database filter should already have removed everything restricted.
    // If anything slips through (a bug, a misconfigured database), drop it and raise the alarm.
    const allowed = candidates.filter((hit) => canTeamAccessChunk(team, hit.metadata));
    if (allowed.length !== candidates.length) {
      // Only counts and the team are logged, never the restricted text.
      logger.error(
        `SECURITY: vector store returned ${candidates.length - allowed.length} chunk(s) the ${team} team may not read. They were dropped.`,
      );
    }

    return rerank(query, allowed, topK);
  }
}

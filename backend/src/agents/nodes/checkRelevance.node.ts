import type { LlmClient } from "../../services/llm.service.js";
import { MIN_SIMILARITY } from "../agentConfig.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";
import { parseModelJson } from "../parseModelJson.js";
import { RELEVANCE_SYSTEM, relevanceUserPrompt } from "../prompts.js";

// NODE 4: checkRelevance
// Decides whether the search results can answer the question. Two filters, cheapest first:
//   1. Score filter (plain code): chunks with a low vector similarity are dropped.
//   2. Model filter: the model reads the survivors and lists the ones that really help.
//
// Both filters can only REMOVE chunks. The model cannot add a chunk or bring back a dropped one,
// so it can never widen what the answer is allowed to use.
// One extra rule: if the model finds at least one helpful passage, the best-ranked passage is kept
// too. A small model sometimes drops it (for example it did not link "hotel" to "accommodation"),
// and the answer step can still ignore a passage that does not help.
// If nothing is left, the results are "weak" and the graph decides what to do next
// (rewrite once, or give up).
export function createCheckRelevanceNode(llm: LlmClient) {
  return async (state: AgentStateType): Promise<AgentUpdate> => {
    const candidates = state.retrievedChunks.filter((chunk) => chunk.similarity >= MIN_SIMILARITY);

    if (candidates.length === 0) {
      return { relevance: "weak", relevantChunks: [], steps: ["checkRelevance"] };
    }

    const reply = await llm.complete({
      system: RELEVANCE_SYSTEM,
      user: relevanceUserPrompt(state.question, candidates),
      json: true,
    });
    const relevantChunks = pickChunks(candidates, parseModelJson(reply)?.relevant);

    return {
      relevance: relevantChunks.length > 0 ? "relevant" : "weak",
      relevantChunks,
      steps: ["checkRelevance"],
    };
  };
}

// Turns the model's list of passage numbers (1-based) into chunks. Invalid numbers are ignored.
// If the reply is not a list at all, we keep the score-filtered candidates: the answer step
// and the grounding check still guard the final answer.
function pickChunks<T>(candidates: T[], relevant: unknown): T[] {
  if (!Array.isArray(relevant)) return candidates;

  const numbers = new Set(relevant.filter((n): n is number => Number.isInteger(n)));
  const picked = candidates.filter((_chunk, index) => numbers.has(index + 1));
  if (picked.length === 0) return [];

  // `candidates` is sorted best first, so index 0 is the best-ranked passage.
  return candidates.filter((chunk, index) => index === 0 || picked.includes(chunk));
}

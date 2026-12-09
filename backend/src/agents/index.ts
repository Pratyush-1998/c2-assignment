import { createOllamaLlmService } from "../services/llm.service.js";
import { getRagServices } from "../services/rag/index.js";
import { KnowledgeAgent } from "./knowledgeAgent.js";

// Builds the agent once and shares it (same pattern as getRagServices).
// The controller calls getKnowledgeAgent(); tests replace this module with a fake.

let instance: KnowledgeAgent | null = null;

export function getKnowledgeAgent(): KnowledgeAgent {
  if (!instance) {
    instance = new KnowledgeAgent({
      llm: createOllamaLlmService(),
      retrieval: getRagServices().retrieval,
    });
  }
  return instance;
}

import { vi } from "vitest";
import { ANSWER_SYSTEM, RELEVANCE_SYSTEM, REWRITE_SYSTEM, ROUTER_SYSTEM } from "../../src/agents/prompts.js";
import type { LlmClient, LlmRequest } from "../../src/services/llm.service.js";
import type { RetrievedChunk } from "../../src/services/rag/ragTypes.js";

// A scripted stand-in for the language model. Each agent step uses a different system prompt, so
// the fake can tell the steps apart and reply with whatever the test wants for that step.

type Reply = string | ((request: LlmRequest) => string);

export interface LlmScript {
  route?: Reply;
  relevance?: Reply;
  rewrite?: Reply;
  answer?: Reply;
}

export type AgentStep = "route" | "relevance" | "rewrite" | "answer";

const SYSTEM_TO_STEP = new Map<string, AgentStep>([
  [ROUTER_SYSTEM, "route"],
  [RELEVANCE_SYSTEM, "relevance"],
  [REWRITE_SYSTEM, "rewrite"],
  [ANSWER_SYSTEM, "answer"],
]);

export function createFakeLlm(script: LlmScript = {}) {
  const requests: Array<LlmRequest & { step: AgentStep }> = [];

  const complete = vi.fn(async (request: LlmRequest): Promise<string> => {
    const step = SYSTEM_TO_STEP.get(request.system);
    if (!step) throw new Error("FakeLlm: unknown system prompt");
    requests.push({ ...request, step });

    const reply = script[step];
    if (reply === undefined) throw new Error(`FakeLlm: no reply scripted for "${step}"`);
    return typeof reply === "function" ? reply(request) : reply;
  });

  const llm: LlmClient = { complete };
  return {
    llm,
    requests,
    callsFor: (step: AgentStep) => requests.filter((request) => request.step === step),
  };
}

// A chunk as the retrieval service returns it, with sensible defaults.
export function makeChunk(overrides: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return {
    documentId: "hr-leave-policy",
    documentName: "Employee Leave Policy",
    section: "Section 2.1 - Annual Leave",
    version: "3.2",
    lastUpdated: "2026-10-14",
    text: "Full-time employees are entitled to 24 days of paid annual leave per calendar year.",
    similarity: 0.8,
    score: 0.8,
    ...overrides,
  };
}

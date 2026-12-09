import type { LlmClient } from "../../services/llm.service.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";
import { ANSWER_SYSTEM, answerUserPrompt } from "../prompts.js";

// NODE 6: generateAnswer
// The model writes an answer from the relevant passages ONLY. It is given nothing else: no
// team name, no other documents, no tools.
//
// The result is a DRAFT. It is not shown to the user until verifyAnswer approves it.
export function createGenerateAnswerNode(llm: LlmClient) {
  return async (state: AgentStateType): Promise<AgentUpdate> => {
    const draftAnswer = await llm.complete({
      system: ANSWER_SYSTEM,
      user: answerUserPrompt(state.question, state.relevantChunks),
    });

    return { draftAnswer, steps: ["generateAnswer"] };
  };
}

import { groundAnswer } from "../answerGrounding.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";

// NODE 7: verifyAnswer
// Checks the draft with plain code (see answerGrounding.ts). A draft that does not cite a real
// passage, or states a number that is not in the passages, is thrown away and the graph
// answers "I don't know..." instead.
// If it passes, the citations (document name, section, version) are built from the stored
// metadata of the passages that were used.
export function verifyAnswer(state: AgentStateType): AgentUpdate {
  const grounded = groundAnswer(state.draftAnswer, state.relevantChunks);

  if (!grounded) {
    return { outcome: null, steps: ["verifyAnswer"] }; // the next edge sends us to noAnswer
  }

  return {
    outcome: "answered",
    content: grounded.content,
    citations: grounded.citations,
    steps: ["verifyAnswer"],
  };
}

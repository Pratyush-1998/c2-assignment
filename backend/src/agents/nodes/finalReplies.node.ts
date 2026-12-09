import { NO_ANSWER_TEXT, SMALL_TALK_TEXT } from "../agentConfig.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";

// The two "fixed text" endings of the graph. The model writes none of this text.

// NODE 8: noAnswer
// Used when nothing relevant was found, the question is off topic, or the draft failed verification.
export function noAnswer(_state: AgentStateType): AgentUpdate {
  return { outcome: "unknown", content: NO_ANSWER_TEXT, citations: [], steps: ["noAnswer"] };
}

// NODE 9: smallTalkReply
// Used for greetings and thanks. It states no company facts, so there is nothing to cite.
export function smallTalkReply(_state: AgentStateType): AgentUpdate {
  return { outcome: "small_talk", content: SMALL_TALK_TEXT, citations: [], steps: ["smallTalkReply"] };
}

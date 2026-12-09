import type { LlmClient } from "../../services/llm.service.js";
import type { AgentStateType, AgentUpdate, QuestionType } from "../agentState.js";
import { parseModelJson } from "../parseModelJson.js";
import { ROUTER_SYSTEM, routerUserPrompt } from "../prompts.js";

// NODE 2: routeQuestion
// Understands the question and sorts it into one of three types. The next step depends on it:
//   knowledge_question -> search the documents
//   small_talk         -> friendly fixed reply
//   off_topic          -> "I don't know..." (our documents cannot answer it)
//
// The model only picks a label. If its reply is missing or unreadable we use "knowledge_question",
// which is the safe default: the question then goes through retrieval and the normal checks.
// Small models mislabel questions as greetings now and then, so "small_talk" is only accepted
// when the message really looks like one (short, and not a question).
export function createRouteQuestionNode(llm: LlmClient) {
  return async (state: AgentStateType): Promise<AgentUpdate> => {
    const reply = await llm.complete({ system: ROUTER_SYSTEM, user: routerUserPrompt(state.question), json: true });
    const questionType = toQuestionType(parseModelJson(reply)?.type, state.question);

    return {
      questionType,
      searchQuery: state.question, // the first search uses the employee's own words
      steps: ["routeQuestion"],
    };
  };
}

const MAX_SMALL_TALK_WORDS = 6;

function toQuestionType(value: unknown, question: string): QuestionType {
  if (value === "off_topic") return value;
  if (value === "small_talk" && looksLikeSmallTalk(question)) return value;
  return "knowledge_question";
}

function looksLikeSmallTalk(question: string): boolean {
  return !question.includes("?") && question.trim().split(/\s+/).length <= MAX_SMALL_TALK_WORDS;
}

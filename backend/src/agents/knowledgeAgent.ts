import { END, START, StateGraph } from "@langchain/langgraph";
import type { Team } from "../config/teams.js";
import type { LlmClient } from "../services/llm.service.js";
import type { RetrievalService } from "../services/rag/retrieval.service.js";
import { GRAPH_STEP_LIMIT, MAX_REWRITES } from "./agentConfig.js";
import {
  AgentInput,
  AgentOutput,
  AgentState,
  type AgentStateType,
  type Citation,
  type Outcome,
  type QuestionType,
} from "./agentState.js";
import { createCheckRelevanceNode } from "./nodes/checkRelevance.node.js";
import { noAnswer, smallTalkReply } from "./nodes/finalReplies.node.js";
import { createGenerateAnswerNode } from "./nodes/generateAnswer.node.js";
import { getTeamContext } from "./nodes/getTeamContext.node.js";
import { createRetrieveNode } from "./nodes/retrieveDocuments.node.js";
import { createRewriteQueryNode } from "./nodes/rewriteQuery.node.js";
import { createRouteQuestionNode } from "./nodes/routeQuestion.node.js";
import { verifyAnswer } from "./nodes/verifyAnswer.node.js";

// THE GRAPH. Nodes are the steps, edges say which step comes next.
// Straight arrows are normal edges. The three "decision" points are conditional edges: a small
// function looks at the state and picks the next node. These functions are plain code, so the
// language model can never choose a path that code does not allow.
//
//   START -> getTeamContext -> routeQuestion -+-> retrieve -> checkRelevance -+-> generateAnswer -> verifyAnswer -+-> END
//                                             |        ^                      |                                  |
//                                             |        +---- rewriteQuery <---+ (weak, first time only)          +-> noAnswer
//                                             +-> smallTalkReply -> END       +-> noAnswer (weak, rewrite used)
//                                             +-> noAnswer -> END
//
// Run `npm run agent:diagram` to print the diagram that LangGraph generates from this code.

export interface KnowledgeAgentDeps {
  llm: LlmClient;
  retrieval: Pick<RetrievalService, "retrieve">;
}

// Decision 1, after routeQuestion: what kind of question is it?
export function routeAfterQuestionType(state: AgentStateType): "search" | "chat" | "unknown" {
  if (state.questionType === "small_talk") return "chat";
  if (state.questionType === "off_topic") return "unknown";
  return "search";
}

// Decision 2, after checkRelevance: can we answer? If not, may we still rewrite?
// MAX_REWRITES is checked HERE, so the query is rewritten at most once.
export function routeAfterRelevanceCheck(state: AgentStateType): "answer" | "rewrite" | "unknown" {
  if (state.relevance === "relevant") return "answer";
  if (state.rewriteCount < MAX_REWRITES) return "rewrite";
  return "unknown";
}

// Decision 3, after verifyAnswer: did the draft pass the grounding check?
export function routeAfterVerification(state: AgentStateType): "done" | "unknown" {
  return state.outcome === "answered" ? "done" : "unknown";
}

export function buildKnowledgeGraph({ llm, retrieval }: KnowledgeAgentDeps) {
  return new StateGraph({ stateSchema: AgentState, input: AgentInput, output: AgentOutput })
    .addNode("getTeamContext", getTeamContext)
    .addNode("routeQuestion", createRouteQuestionNode(llm))
    .addNode("retrieve", createRetrieveNode(retrieval))
    .addNode("checkRelevance", createCheckRelevanceNode(llm))
    .addNode("rewriteQuery", createRewriteQueryNode(llm))
    .addNode("generateAnswer", createGenerateAnswerNode(llm))
    .addNode("verifyAnswer", verifyAnswer)
    .addNode("noAnswer", noAnswer)
    .addNode("smallTalkReply", smallTalkReply)
    .addEdge(START, "getTeamContext")
    .addEdge("getTeamContext", "routeQuestion")
    .addConditionalEdges("routeQuestion", routeAfterQuestionType, {
      search: "retrieve",
      chat: "smallTalkReply",
      unknown: "noAnswer",
    })
    .addEdge("retrieve", "checkRelevance")
    .addConditionalEdges("checkRelevance", routeAfterRelevanceCheck, {
      answer: "generateAnswer",
      rewrite: "rewriteQuery",
      unknown: "noAnswer",
    })
    .addEdge("rewriteQuery", "retrieve")
    .addEdge("generateAnswer", "verifyAnswer")
    .addConditionalEdges("verifyAnswer", routeAfterVerification, { done: END, unknown: "noAnswer" })
    .addEdge("noAnswer", END)
    .addEdge("smallTalkReply", END)
    .compile();
}

// What callers get back.
export interface AgentResult {
  outcome: Outcome;
  content: string;
  citations: Citation[];
  questionType: QuestionType;
  steps: string[]; // node names in the order they ran (no question or document text)
}

export class KnowledgeAgent {
  private readonly graph: ReturnType<typeof buildKnowledgeGraph>;

  constructor(deps: KnowledgeAgentDeps) {
    this.graph = buildKnowledgeGraph(deps);
  }

  // `team` MUST come from the authenticated API key (getAuthenticatedTeam). It travels in the run
  // config, not in the graph input, and the getTeamContext node validates it.
  async ask({ team, question }: { team: Team; question: string }): Promise<AgentResult> {
    const result = await this.graph.invoke({ question }, { configurable: { team }, recursionLimit: GRAPH_STEP_LIMIT });

    return {
      outcome: result.outcome ?? "unknown", // fail safe: no outcome means no answer
      content: result.content,
      citations: result.citations,
      questionType: result.questionType ?? "knowledge_question",
      steps: result.steps,
    };
  }
}

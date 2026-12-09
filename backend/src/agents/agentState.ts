import { Annotation } from "@langchain/langgraph";
import { isTeam, type Team } from "../config/teams.js";
import type { RetrievedChunk } from "../services/rag/ragTypes.js";
import { HttpError } from "../utils/errors.js";

// LangGraph STATE = the agent's notebook. Every node reads it and returns the fields it wants to
// change. LangGraph merges those changes into the notebook and moves on to the next node.

export type QuestionType = "knowledge_question" | "small_talk" | "off_topic";

// "answered"  = a reply built from documents, with citations
// "unknown"   = nothing relevant found: the reply is NO_ANSWER_TEXT
// "small_talk"= a greeting or thanks, answered with a fixed text (no company facts)
export type Outcome = "answered" | "unknown" | "small_talk";

export interface Citation {
  id: number; // the [1], [2]... marker used in the answer text
  documentId: string;
  documentName: string;
  section: string;
  version: string;
  lastUpdated: string;
  excerpt: string;
}

export type Relevance = "relevant" | "weak";

// How a notebook field is updated:
//   replace = the node's new value replaces the old one (most fields)
//   append  = new items are added to the end of the list (`steps`)
// They are defined ONCE and shared, because LangGraph needs a field that appears in the input,
// state and output schemas to be identical in each of them.
const replace = <T>(_current: T, next: T): T => next;
const append = (current: string[], next: string[]): string[] => current.concat(next);

function field<T>(initial: () => T) {
  return Annotation<T>({ reducer: replace, default: initial });
}

function stepsField() {
  return Annotation<string[]>({ reducer: append, default: () => [] });
}

// What the caller may give the graph: ONLY the question.
// The team is deliberately NOT an input. It enters through the run config and is read by the
// getTeamContext node (see knowledgeAgent.ts).
export const AgentInput = Annotation.Root({
  question: field(() => ""),
});

// The whole notebook.
export const AgentState = Annotation.Root({
  question: field(() => ""),
  team: field<Team | null>(() => null), // set by getTeamContext, read by retrieve
  questionType: field<QuestionType | null>(() => null),
  searchQuery: field(() => ""), // what we search for (the question, later maybe rewritten)
  rewriteCount: field(() => 0),
  retrievedChunks: field<RetrievedChunk[]>(() => []), // authorized chunks from the last search
  relevance: field<Relevance | null>(() => null),
  relevantChunks: field<RetrievedChunk[]>(() => []), // the chunks the answer may use
  draftAnswer: field(() => ""), // the model's raw text, not shown to the user until verified
  outcome: field<Outcome | null>(() => null),
  content: field(() => ""), // the final reply text
  citations: field<Citation[]>(() => []),
  steps: stepsField(), // every node adds its own name, so we can see which path the question took
});

// What the graph returns to the caller.
export const AgentOutput = Annotation.Root({
  outcome: field<Outcome | null>(() => null),
  content: field(() => ""),
  citations: field<Citation[]>(() => []),
  questionType: field<QuestionType | null>(() => null),
  steps: stepsField(),
});

export type AgentStateType = typeof AgentState.State;
export type AgentUpdate = typeof AgentState.Update;

// Fails closed: a node that needs the team stops the run if it is missing or invalid.
export function requireTeam(state: AgentStateType): Team {
  if (!state.team || !isTeam(state.team)) {
    throw new HttpError(401, "Invalid or missing API key");
  }
  return state.team;
}

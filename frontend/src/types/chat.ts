// A reference to the part of a document that supports an answer.
export interface Citation {
  documentId: string;
  documentName: string;
  section: string;
  version: string;
  excerpt: string;
}

// "answered" = found in documents, "unknown" = the assistant could not find an answer.
export type AnswerOutcome = "answered" | "unknown";

// What the API returns for one question.
export interface ChatAnswer {
  outcome: AnswerOutcome;
  content: string;
  citations: Citation[];
}

// A discriminated union: check `role` and TypeScript knows which fields exist.
export interface UserMessage {
  id: string;
  role: "user";
  content: string;
}

export interface AssistantMessage extends ChatAnswer {
  id: string;
  role: "assistant";
}

export type ChatMessage = UserMessage | AssistantMessage;

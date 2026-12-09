import chatJson from "../mocks/chat.json";
import type { ChatAnswer, Citation } from "../types/chat";
import { apiPost } from "./apiClient";

const NO_ANSWER_FALLBACK = "I don't know based on the available knowledge sources.";

interface AskApiCitation {
  documentName: string;
  section: string;
  version: string;
}

interface AskApiResponse {
  success?: boolean;
  answer?: string;
  citations?: AskApiCitation[];
  error?: string;
}

export function getSuggestedQuestions(): Promise<string[]> {
  return Promise.resolve((chatJson as { suggestedQuestions: string[] }).suggestedQuestions);
}

/** Maps POST /ask JSON to the shape used by the chat UI. */
export function mapAskResponse(status: number, body: AskApiResponse): ChatAnswer {
  const answer = typeof body.answer === "string" ? body.answer : "";
  const rawCitations = Array.isArray(body.citations) ? body.citations : [];

  const citations: Citation[] = rawCitations.map((item) => ({
    documentId: "",
    documentName: item.documentName,
    section: item.section,
    version: item.version,
    excerpt: "",
  }));

  if (status === 404 || body.success === false) {
    return {
      outcome: "unknown",
      content: answer || NO_ANSWER_FALLBACK,
      citations: [],
    };
  }

  return { outcome: "answered", content: answer, citations };
}

export async function askQuestion(question: string): Promise<ChatAnswer> {
  const { status, data } = await apiPost<AskApiResponse>("/ask", { question });
  if (status === 401) {
    throw new Error("Your session expired. Please sign in again.");
  }
  return mapAskResponse(status, data);
}
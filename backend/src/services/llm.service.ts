import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOllama } from "@langchain/ollama";
import { env } from "../config/env.js";
import { describeError, HttpError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

// The ONLY place that talks to the language model (Ollama, running on this machine).
// Nothing is sent to an outside service.
//
// The LLM is a plain "text in, text out" helper here. It gets no tools, no database access and
// no knowledge of the caller's team, so it has no way to read or change anything.

export interface LlmRequest {
  system: string; // the rules for the model
  user: string; // the task and the data
  json?: boolean; // ask Ollama to reply with valid JSON only
}

// The agent depends on this small interface, so tests can pass a scripted fake instead of Ollama.
export interface LlmClient {
  complete(request: LlmRequest): Promise<string>;
}

const REQUEST_TIMEOUT_MS = 120_000; // the first call can be slow while Ollama loads the model

export class LlmService implements LlmClient {
  private readonly chat: ChatOllama;

  constructor(chat: ChatOllama) {
    this.chat = chat;
  }

  async complete({ system, user, json = false }: LlmRequest): Promise<string> {
    try {
      const reply = await this.chat.invoke([new SystemMessage(system), new HumanMessage(user)], {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(json ? { format: "json" } : {}),
      });
      return typeof reply.content === "string" ? reply.content : "";
    } catch (error) {
      // Log a short description, never the prompt (it contains the question and document text).
      logger.error(`Language model request failed (${describeError(error)})`);
      throw new HttpError(503, "Language model is unavailable");
    }
  }
}

export function createOllamaLlmService(): LlmService {
  return new LlmService(
    new ChatOllama({
      baseUrl: env.ollamaBaseUrl,
      model: env.ollamaModel,
      temperature: 0, // same question, same answer: no creative guessing
      numCtx: 4096,
    }),
  );
}

import type { Embeddings } from "@langchain/core/embeddings";
import { OllamaEmbeddings } from "@langchain/ollama";
import { env } from "../../config/env.js";
import { describeError, HttpError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";

// STEP 3 of ingestion and STEP 1 of retrieval: turn text into vectors (lists of numbers).
// Texts with similar meaning get similar vectors, which is what makes semantic search work.
//
// This class wraps any LangChain `Embeddings` object. In production that is Ollama (local, nothing
// leaves the machine). In tests we pass a fake one.

export interface EmbeddingPrefixes {
  queryPrefix?: string; // added before every question, e.g. "search_query: "
  documentPrefix?: string; // added before every document chunk, e.g. "search_document: "
}

export class EmbeddingService {
  private readonly embeddings: Embeddings;
  private readonly queryPrefix: string;
  private readonly documentPrefix: string;

  constructor(embeddings: Embeddings, prefixes: EmbeddingPrefixes = {}) {
    this.embeddings = embeddings;
    this.queryPrefix = prefixes.queryPrefix ?? "";
    this.documentPrefix = prefixes.documentPrefix ?? "";
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const prefixed = texts.map((text) => this.documentPrefix + text);
    const vectors = await this.run(() => this.embeddings.embedDocuments(prefixed));

    // Sanity checks: one vector per text, all the same size.
    const size = vectors[0]?.length ?? 0;
    if (vectors.length !== texts.length || size === 0 || vectors.some((v) => v.length !== size)) {
      logger.error("Embedding service returned an unexpected result");
      throw new HttpError(503, "Embedding service returned an invalid response");
    }

    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    const vector = await this.run(() => this.embeddings.embedQuery(this.queryPrefix + text));

    if (vector.length === 0) {
      logger.error("Embedding service returned an empty vector");
      throw new HttpError(503, "Embedding service returned an invalid response");
    }

    return vector;
  }

  // Turns any failure (Ollama stopped, model missing...) into one clean 503.
  // We log a short description of the error, never the text we were embedding.
  private async run<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      logger.error(`Embedding request failed (${describeError(error)})`);
      throw new HttpError(503, "Embedding service is unavailable");
    }
  }
}

export function createOllamaEmbeddingService(): EmbeddingService {
  return new EmbeddingService(
    new OllamaEmbeddings({ baseUrl: env.ollamaBaseUrl, model: env.ollamaEmbedModel }),
    { queryPrefix: env.embedQueryPrefix, documentPrefix: env.embedDocumentPrefix },
  );
}

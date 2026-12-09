import { CatalogService } from "./catalog.service.js";
import { DocumentChunker } from "./documentChunker.service.js";
import { DocumentParser } from "./documentParser.service.js";
import { createOllamaEmbeddingService } from "./embedding.service.js";
import { IngestionService } from "./ingestion.service.js";
import { RetrievalService } from "./retrieval.service.js";
import { createVectorStoreService } from "./vectorStore.service.js";

// Builds the RAG services and connects them together (one shared instance for the whole app).
// Controllers call getRagServices(); tests replace this module with fakes.

export interface RagServices {
  ingestion: IngestionService;
  retrieval: RetrievalService;
  catalog: CatalogService;
}

let instance: RagServices | null = null;

export function getRagServices(): RagServices {
  if (!instance) {
    const embeddings = createOllamaEmbeddingService();
    const vectorStore = createVectorStoreService();

    instance = {
      ingestion: new IngestionService(new DocumentParser(), new DocumentChunker(), embeddings, vectorStore),
      retrieval: new RetrievalService(embeddings, vectorStore),
      catalog: new CatalogService(vectorStore),
    };
  }
  return instance;
}

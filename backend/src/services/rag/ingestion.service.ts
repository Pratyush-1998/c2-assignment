import { randomUUID } from "node:crypto";
import { isDocumentOwnerTeam } from "../../config/teams.js";
import { HttpError } from "../../utils/errors.js";
import type { DocumentChunker } from "./documentChunker.service.js";
import type { DocumentParser } from "./documentParser.service.js";
import type { EmbeddingService } from "./embedding.service.js";
import type { DocumentInfo, DocumentOwner, DocumentVisibility } from "./ragTypes.js";
import type { VectorStore } from "./vectorStore.service.js";

// INGESTION: file in, searchable chunks out.
//   parse -> chunk -> embed -> store (replacing any older version of the same document)

export interface IngestDocumentInput {
  file: Buffer;
  fileName: string;
  team: DocumentOwner; // "public" only together with visibility "public"
  visibility: DocumentVisibility;
  documentId?: string; // generated if missing
  documentName?: string; // defaults to the file name
  version?: string; // defaults to "1.0"
  lastUpdated?: string; // "YYYY-MM-DD", defaults to today
}

export interface IngestResult extends DocumentInfo {
  chunkCount: number;
  sectionCount: number;
}

const VERSION_PATTERN = /^\d+\.\d+(\.\d+)?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_NAME_LENGTH = 200;

export class IngestionService {
  private readonly parser: DocumentParser;
  private readonly chunker: DocumentChunker;
  private readonly embeddings: EmbeddingService;
  private readonly vectorStore: VectorStore;

  constructor(
    parser: DocumentParser,
    chunker: DocumentChunker,
    embeddings: EmbeddingService,
    vectorStore: VectorStore,
  ) {
    this.parser = parser;
    this.chunker = chunker;
    this.embeddings = embeddings;
    this.vectorStore = vectorStore;
  }

  async ingest(input: IngestDocumentInput): Promise<IngestResult> {
    const info = this.buildDocumentInfo(input);

    const parsed = await this.parser.parse(input.file, input.fileName);
    const chunks = await this.chunker.chunk(parsed.text, info);
    if (chunks.length === 0) {
      throw new HttpError(422, "The document has no usable text content.");
    }

    // Embed BEFORE deleting anything: if Ollama is down, the old version stays searchable.
    const vectors = await this.embeddings.embedDocuments(chunks.map((chunk) => chunk.embeddingText));

    await this.vectorStore.deleteDocument(info.documentId);
    await this.vectorStore.upsertChunks(chunks, vectors);

    const sectionCount = new Set(chunks.map((chunk) => chunk.metadata.section)).size;
    return { ...info, chunkCount: chunks.length, sectionCount };
  }

  // Validates and cleans all metadata. It ends up on every chunk, so it must be well-formed.
  private buildDocumentInfo(input: IngestDocumentInput): DocumentInfo {
    const { team, visibility } = input;

    // Consistency: public documents have owner "public"; team documents belong to one real team.
    if (visibility === "public") {
      if (team !== "public") throw new HttpError(400, "Invalid combination of team and visibility.");
    } else if (!isDocumentOwnerTeam(team) || team === "public") {
      throw new HttpError(400, "Invalid combination of team and visibility.");
    }

    const documentId = input.documentId ?? `doc-${randomUUID()}`;
    const version = input.version ?? "1.0";
    const lastUpdated = input.lastUpdated ?? new Date().toISOString().slice(0, 10);
    const defaultName = input.fileName.replace(/\.[^.]+$/, "");
    // Remove control characters, keep the name to a sensible length.
    const documentName = (input.documentName ?? defaultName).replace(/[\u0000-\u001F\u007F]/g, "").trim();

    if (!ID_PATTERN.test(documentId)) throw new HttpError(400, "Invalid document id.");
    if (!VERSION_PATTERN.test(version)) throw new HttpError(400, "Version must look like 1.0 or 2.3.1.");
    if (!DATE_PATTERN.test(lastUpdated) || Number.isNaN(Date.parse(lastUpdated))) {
      throw new HttpError(400, "lastUpdated must be a date like 2026-12-02.");
    }
    if (documentName === "" || documentName.length > MAX_NAME_LENGTH) {
      throw new HttpError(400, `Document name must be 1-${MAX_NAME_LENGTH} characters.`);
    }

    return { documentId, documentName, team, version, lastUpdated, visibility };
  }
}

import { Embeddings } from "@langchain/core/embeddings";
import type { Team } from "../../src/config/teams.js";
import { canTeamAccessChunk } from "../../src/services/access.service.js";
import type { ChunkMetadata, DocumentChunk, StoredChunk, VectorSearchHit } from "../../src/services/rag/ragTypes.js";
import { tokenize } from "../../src/services/rag/reranker.js";
import type { VectorStore } from "../../src/services/rag/vectorStore.service.js";

// Test doubles that let us test the whole pipeline without Ollama or ChromaDB.

const DIMENSIONS = 512;

function hashToken(token: string): number {
  let hash = 5381;
  for (const char of token) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return hash % DIMENSIONS;
}

// A simple "bag of words" embedding: texts that share words get similar vectors.
export function fakeEmbed(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  for (const token of tokenize(text)) vector[hashToken(token)] = (vector[hashToken(token)] ?? 0) + 1;

  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / length);
}

export class FakeEmbeddings extends Embeddings {
  constructor() {
    super({});
  }
  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map(fakeEmbed);
  }
  async embedQuery(text: string): Promise<number[]> {
    return fakeEmbed(text);
  }
}

function cosine(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
}

// Behaves like ChromaDB WITH the team filter: only returns what the team may read.
export class InMemoryVectorStore implements VectorStore {
  records: Array<{ chunk: DocumentChunk; embedding: number[] }> = [];
  searchCalls: Array<{ team: Team; limit: number }> = [];

  async upsertChunks(chunks: DocumentChunk[], embeddings: number[][]): Promise<void> {
    chunks.forEach((chunk, i) => {
      this.records = this.records.filter((record) => record.chunk.id !== chunk.id);
      this.records.push({ chunk, embedding: embeddings[i] ?? [] });
    });
  }

  async deleteDocument(documentId: string): Promise<void> {
    this.records = this.records.filter((record) => record.chunk.metadata.documentId !== documentId);
  }

  async searchForTeam(embedding: number[], team: Team, limit: number): Promise<VectorSearchHit[]> {
    this.searchCalls.push({ team, limit });
    return this.rank(embedding, limit, (record) => canTeamAccessChunk(team, record.chunk.metadata));
  }

  async listChunkMetadataForTeam(team: Team): Promise<ChunkMetadata[]> {
    return this.records.filter((r) => canTeamAccessChunk(team, r.chunk.metadata)).map((r) => r.chunk.metadata);
  }

  async getDocumentChunksForTeam(team: Team, documentId: string): Promise<StoredChunk[]> {
    return this.records
      .filter((r) => r.chunk.metadata.documentId === documentId && canTeamAccessChunk(team, r.chunk.metadata))
      .map((r) => ({ id: r.chunk.id, text: r.chunk.text, metadata: r.chunk.metadata }));
  }

  protected rank(
    embedding: number[],
    limit: number,
    allow: (record: { chunk: DocumentChunk; embedding: number[] }) => boolean,
  ): VectorSearchHit[] {
    return this.records
      .filter(allow)
      .map((record) => ({
        id: record.chunk.id,
        text: record.chunk.text,
        metadata: record.chunk.metadata,
        similarity: Math.max(0, cosine(embedding, record.embedding)),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
}

// A BROKEN store that ignores the team and returns everything. Used to prove that the retrieval
// layer's second safety check still blocks restricted chunks.
export class LeakyVectorStore extends InMemoryVectorStore {
  override async searchForTeam(embedding: number[], _team: Team, limit: number): Promise<VectorSearchHit[]> {
    return this.rank(embedding, limit, () => true);
  }

  override async listChunkMetadataForTeam(): Promise<ChunkMetadata[]> {
    return this.records.map((r) => r.chunk.metadata);
  }

  override async getDocumentChunksForTeam(_team: Team, documentId: string): Promise<StoredChunk[]> {
    return this.records
      .filter((r) => r.chunk.metadata.documentId === documentId)
      .map((r) => ({ id: r.chunk.id, text: r.chunk.text, metadata: r.chunk.metadata }));
  }
}

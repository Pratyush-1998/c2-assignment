import type { DocumentOwnerTeam } from "../../config/teams.js";

// Shared types for the RAG pipeline (Retrieval-Augmented Generation):
//   upload -> parse -> chunk -> embed -> store   (ingestion)
//   question -> embed -> filtered search -> rerank -> cited results   (retrieval)

// Who owns a document. "public" documents belong to no single team.
export type DocumentOwner = DocumentOwnerTeam | "public";

// "public" = every team may read it. "team" = only the owner team may read it.
export type DocumentVisibility = "public" | "team";

// Facts about the WHOLE document. They are copied onto every chunk.
export interface DocumentInfo {
  documentId: string;
  documentName: string;
  team: DocumentOwner;
  version: string;
  lastUpdated: string; // "YYYY-MM-DD"
  visibility: DocumentVisibility;
}

// What we store next to every chunk's vector in ChromaDB.
// SECURITY: `team` and `visibility` are what the retrieval filter uses.
export interface ChunkMetadata extends DocumentInfo {
  section: string;
  chunkIndex: number;
}

export interface DocumentChunk {
  id: string;
  text: string; // the original text (this is what we show in citations)
  embeddingText: string; // text we embed: document name + section + text, for better search
  metadata: ChunkMetadata;
}

// One result straight from the vector database.
export interface VectorSearchHit {
  id: string;
  text: string;
  metadata: ChunkMetadata;
  similarity: number; // 0..1, higher = more similar
}

// One stored chunk read back by id/metadata (not by similarity), e.g. to rebuild a whole section.
export interface StoredChunk {
  id: string;
  text: string;
  metadata: ChunkMetadata;
}

// What the API returns: everything needed to show a citation.
export interface RetrievedChunk {
  documentId: string;
  documentName: string;
  section: string;
  version: string;
  lastUpdated: string;
  text: string;
  similarity: number; // raw vector similarity
  score: number; // final score after reranking (0..1)
}

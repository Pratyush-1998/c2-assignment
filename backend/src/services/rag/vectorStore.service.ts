import { ChromaClient, type Collection, type Metadata, type Where } from "chromadb";
import { env } from "../../config/env.js";
import { documentOwnerForAuthTeam, isDocumentOwnerTeam, isPublicOnlyTeam, type Team } from "../../config/teams.js";
import { describeError, HttpError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import type { ChunkMetadata, DocumentChunk, StoredChunk, VectorSearchHit } from "./ragTypes.js";

// STEP 4 of ingestion and STEP 2 of retrieval: store vectors in ChromaDB and search them.
//
// SECURITY - READ THIS FIRST:
// Every READ method takes a `team` and always sends the metadata filter to ChromaDB, so chunks the
// team may not read are never returned by the database at all. There is deliberately no
// "read everything" method:
//   searchForTeam              similarity search
//   listChunkMetadataForTeam   what documents/sections exist for this team (no text)
//   getDocumentChunksForTeam   all chunks of ONE document, for this team

export interface VectorStore {
  upsertChunks(chunks: DocumentChunk[], embeddings: number[][]): Promise<void>;
  deleteDocument(documentId: string): Promise<void>;
  searchForTeam(embedding: number[], team: Team, limit: number): Promise<VectorSearchHit[]>;
  listChunkMetadataForTeam(team: Team): Promise<ChunkMetadata[]>;
  getDocumentChunksForTeam(team: Team, documentId: string): Promise<StoredChunk[]>;
}

const UPSERT_BATCH_SIZE = 100;
const READ_PAGE_SIZE = 500; // chunks fetched per request when reading by metadata
const MAX_CHUNKS_READ = 20_000; // upper bound, so one call can never read an unlimited amount

// The access rule, written as a ChromaDB filter:
//   (visibility = "public")  OR  (visibility = "team" AND team = <the caller's team>)
export function buildTeamFilter(team: Team): Where {
  if (isPublicOnlyTeam(team)) return { visibility: "public" };
  const owner = documentOwnerForAuthTeam(team);
  if (!owner) return { visibility: "public" };
  return {
    $or: [{ visibility: "public" }, { $and: [{ visibility: "team" }, { team: owner }] }],
  };
}

// ChromaDB stores metadata as plain values. These two functions convert in both directions.
function toChromaMetadata(metadata: ChunkMetadata): Metadata {
  return { ...metadata };
}

// Checks every field when reading back. A record with missing or odd metadata is ignored (fail closed).
export function parseChunkMetadata(raw: unknown): ChunkMetadata | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;

  const validOwner = m.team === "public" || isDocumentOwnerTeam(m.team);
  const validVisibility = m.visibility === "public" || m.visibility === "team";

  if (
    typeof m.documentId !== "string" ||
    typeof m.documentName !== "string" ||
    typeof m.section !== "string" ||
    typeof m.version !== "string" ||
    typeof m.lastUpdated !== "string" ||
    typeof m.chunkIndex !== "number" ||
    !validOwner ||
    !validVisibility
  ) {
    return null;
  }

  return {
    documentId: m.documentId,
    documentName: m.documentName,
    section: m.section,
    version: m.version,
    lastUpdated: m.lastUpdated,
    chunkIndex: m.chunkIndex,
    team: m.team as ChunkMetadata["team"],
    visibility: m.visibility as ChunkMetadata["visibility"],
  };
}

export class VectorStoreService implements VectorStore {
  private readonly client: ChromaClient;
  private readonly collectionName: string;
  private collectionPromise: Promise<Collection> | null = null;

  constructor(client: ChromaClient, collectionName: string) {
    this.client = client;
    this.collectionName = collectionName;
  }

  async upsertChunks(chunks: DocumentChunk[], embeddings: number[][]): Promise<void> {
    if (chunks.length !== embeddings.length) {
      throw new Error("chunks and embeddings must have the same length");
    }

    await this.run("upsert", async (collection) => {
      for (let start = 0; start < chunks.length; start += UPSERT_BATCH_SIZE) {
        const batch = chunks.slice(start, start + UPSERT_BATCH_SIZE);
        await collection.upsert({
          ids: batch.map((chunk) => chunk.id),
          embeddings: embeddings.slice(start, start + UPSERT_BATCH_SIZE),
          documents: batch.map((chunk) => chunk.text),
          metadatas: batch.map((chunk) => toChromaMetadata(chunk.metadata)),
        });
      }
    });
  }

  // Removes every chunk of a document (used before re-ingesting a new version).
  async deleteDocument(documentId: string): Promise<void> {
    await this.run("delete", async (collection) => {
      await collection.delete({ where: { documentId } });
    });
  }

  async searchForTeam(embedding: number[], team: Team, limit: number): Promise<VectorSearchHit[]> {
    return this.run("search", async (collection) => {
      const result = await collection.query({
        queryEmbeddings: [embedding],
        nResults: limit,
        where: buildTeamFilter(team), // <-- authorization happens HERE, inside the database query
        include: ["documents", "metadatas", "distances"],
      });

      const ids = result.ids[0] ?? [];
      const hits: VectorSearchHit[] = [];

      ids.forEach((id, i) => {
        const metadata = parseChunkMetadata(result.metadatas[0]?.[i]);
        const text = result.documents[0]?.[i];
        const distance = result.distances[0]?.[i];

        if (!metadata || typeof text !== "string" || typeof distance !== "number") return;

        // The collection uses cosine distance: 0 = identical, 1 = unrelated.
        hits.push({ id, text, metadata, similarity: Math.min(1, Math.max(0, 1 - distance)) });
      });

      return hits;
    });
  }

  // Metadata of every chunk the team may read (no text). Used to list the available documents.
  async listChunkMetadataForTeam(team: Team): Promise<ChunkMetadata[]> {
    const chunks = await this.readByMetadata(team, undefined, false);
    return chunks.map((chunk) => chunk.metadata);
  }

  // Every chunk of ONE document, but only if the team may read it. For a restricted or missing
  // document the result is simply empty, so callers cannot tell the two cases apart.
  async getDocumentChunksForTeam(team: Team, documentId: string): Promise<StoredChunk[]> {
    return this.readByMetadata(team, documentId, true);
  }

  // Reads chunks by metadata (not by similarity), page by page. The team filter is ALWAYS included.
  private async readByMetadata(team: Team, documentId: string | undefined, withText: boolean): Promise<StoredChunk[]> {
    const where: Where = documentId ? { $and: [buildTeamFilter(team), { documentId }] } : buildTeamFilter(team);

    return this.run("read", async (collection) => {
      const chunks: StoredChunk[] = [];

      for (let offset = 0; offset < MAX_CHUNKS_READ; offset += READ_PAGE_SIZE) {
        const page = await collection.get({
          where,
          limit: READ_PAGE_SIZE,
          offset,
          include: withText ? ["documents", "metadatas"] : ["metadatas"],
        });

        page.ids.forEach((id, i) => {
          const metadata = parseChunkMetadata(page.metadatas[i]);
          const text = page.documents[i];
          if (!metadata || (withText && typeof text !== "string")) return; // fail closed

          chunks.push({ id, text: typeof text === "string" ? text : "", metadata });
        });

        if (page.ids.length < READ_PAGE_SIZE) break; // that was the last page
      }

      return chunks;
    });
  }

  // The collection is created on first use, with cosine distance.
  // We compute embeddings ourselves (with Ollama), so we tell Chroma not to use its own function.
  private getCollection(): Promise<Collection> {
    this.collectionPromise ??= this.client.getOrCreateCollection({
      name: this.collectionName,
      embeddingFunction: null,
      configuration: { hnsw: { space: "cosine" } },
    });
    return this.collectionPromise;
  }

  private async run<T>(action: string, work: (collection: Collection) => Promise<T>): Promise<T> {
    try {
      return await work(await this.getCollection());
    } catch (error) {
      this.collectionPromise = null; // try to reconnect next time
      logger.error(`Vector database ${action} failed (${describeError(error)})`);
      throw new HttpError(503, "Vector database is unavailable");
    }
  }
}

export function createVectorStoreService(): VectorStoreService {
  const url = new URL(env.chromaUrl);
  const ssl = url.protocol === "https:";

  const client = new ChromaClient({
    host: url.hostname,
    port: url.port ? Number(url.port) : ssl ? 443 : 80,
    ssl,
  });

  return new VectorStoreService(client, env.chromaCollection);
}

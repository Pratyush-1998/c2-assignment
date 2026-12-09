import type { ChromaClient } from "chromadb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentOwnerForAuthTeam, TEAMS } from "../src/config/teams.js";
import type { ChunkMetadata, DocumentChunk } from "../src/services/rag/ragTypes.js";
import { buildTeamFilter, parseChunkMetadata, VectorStoreService } from "../src/services/rag/vectorStore.service.js";
import { HttpError } from "../src/utils/errors.js";

const metadata: ChunkMetadata = {
  documentId: "doc-1",
  documentName: "Leave Policy",
  section: "Annual Leave",
  team: "hr",
  version: "3.2",
  lastUpdated: "2026-10-14",
  visibility: "team",
  chunkIndex: 0,
};

function makeStore(overrides: { query?: unknown } = {}) {
  const collection = {
    query: vi.fn().mockResolvedValue(
      overrides.query ?? { ids: [[]], documents: [[]], metadatas: [[]], distances: [[]] },
    ),
    upsert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue({ ids: [], documents: [], metadatas: [] }),
  };
  const client = { getOrCreateCollection: vi.fn().mockResolvedValue(collection) };
  const store = new VectorStoreService(client as unknown as ChromaClient, "test_collection");
  return { store, collection, client };
}

const chunk = (index: number): DocumentChunk => ({
  id: `doc-1::${index}`,
  text: `text ${index}`,
  embeddingText: `embed ${index}`,
  metadata: { ...metadata, chunkIndex: index },
});

describe("buildTeamFilter", () => {
  it.each(TEAMS.filter((t) => t !== "general_key"))(
    "allows public chunks OR chunks owned by %s, and nothing else",
    (team) => {
      const owner = documentOwnerForAuthTeam(team)!;
      expect(buildTeamFilter(team)).toEqual({
        $or: [{ visibility: "public" }, { $and: [{ visibility: "team" }, { team: owner }] }],
      });
    },
  );

  it("allows only public chunks for general_key", () => {
    expect(buildTeamFilter("general_key")).toEqual({ visibility: "public" });
  });
});

describe("VectorStoreService.searchForTeam", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends the team filter to ChromaDB with every search", async () => {
    const { store, collection } = makeStore();

    await store.searchForTeam([0.1, 0.2], "finance_key", 20);

    expect(collection.query).toHaveBeenCalledTimes(1);
    const args = collection.query.mock.calls[0]?.[0];
    expect(args.where).toEqual(buildTeamFilter("finance_key"));
    expect(args.nResults).toBe(20);
    expect(args.queryEmbeddings).toEqual([[0.1, 0.2]]);
  });

  it("converts cosine distance to similarity and returns text + metadata", async () => {
    const { store } = makeStore({
      query: { ids: [["doc-1::0"]], documents: [["Some text"]], metadatas: [[metadata]], distances: [[0.25]] },
    });

    const hits = await store.searchForTeam([1], "hr_key", 5);

    expect(hits).toEqual([{ id: "doc-1::0", text: "Some text", metadata, similarity: 0.75 }]);
  });

  it("ignores records with missing or invalid metadata (fail closed)", async () => {
    const { store } = makeStore({
      query: {
        ids: [["a", "b", "c"]],
        documents: [["ok", "no metadata", "bad visibility"]],
        metadatas: [[metadata, null, { ...metadata, visibility: "everyone" }]],
        distances: [[0.1, 0.1, 0.1]],
      },
    });

    const hits = await store.searchForTeam([1], "hr_key", 5);
    expect(hits.map((h) => h.id)).toEqual(["a"]);
  });

  it("creates the collection with cosine distance and without a built-in embedding function", async () => {
    const { store, client } = makeStore();

    await store.searchForTeam([1], "hr_key", 5);

    expect(client.getOrCreateCollection).toHaveBeenCalledWith({
      name: "test_collection",
      embeddingFunction: null,
      configuration: { hnsw: { space: "cosine" } },
    });
  });

  it("turns database errors into a generic 503 without leaking details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, collection } = makeStore();
    collection.query.mockRejectedValue(new Error("connect ECONNREFUSED"));

    const error = await store.searchForTeam([1], "hr_key", 5).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(503);
    expect((error as HttpError).message).toBe("Vector database is unavailable");
  });
});

describe("VectorStoreService reads by metadata (catalog)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lists chunk metadata with the team filter and without fetching text", async () => {
    const { store, collection } = makeStore();
    collection.get.mockResolvedValue({ ids: ["a", "b"], documents: [null, null], metadatas: [metadata, { ...metadata, chunkIndex: 1 }] });

    const result = await store.listChunkMetadataForTeam("finance_key");

    expect(result.map((m) => m.chunkIndex)).toEqual([0, 1]);
    const args = collection.get.mock.calls[0]?.[0];
    expect(args.where).toEqual(buildTeamFilter("finance_key"));
    expect(args.include).toEqual(["metadatas"]);
  });

  it("reads every page until a page is not full", async () => {
    const { store, collection } = makeStore();
    const fullPage = {
      ids: Array.from({ length: 500 }, (_, i) => `id-${i}`),
      documents: Array(500).fill(null),
      metadatas: Array(500).fill(metadata),
    };
    collection.get
      .mockResolvedValueOnce(fullPage)
      .mockResolvedValueOnce({ ids: ["last"], documents: [null], metadatas: [metadata] });

    const result = await store.listChunkMetadataForTeam("hr_key");

    expect(result).toHaveLength(501);
    expect(collection.get).toHaveBeenCalledTimes(2);
    expect(collection.get.mock.calls.map(([args]) => args.offset)).toEqual([0, 500]);
  });

  it("gets the chunks of ONE document with the team filter AND the document id", async () => {
    const { store, collection } = makeStore();
    collection.get.mockResolvedValue({ ids: ["doc-1::0"], documents: ["Some text"], metadatas: [metadata] });

    const result = await store.getDocumentChunksForTeam("hr_key", "doc-1");

    expect(result).toEqual([{ id: "doc-1::0", text: "Some text", metadata }]);
    const args = collection.get.mock.calls[0]?.[0];
    expect(args.where).toEqual({ $and: [buildTeamFilter("hr_key"), { documentId: "doc-1" }] });
    expect(args.include).toEqual(["documents", "metadatas"]);
  });

  it("ignores records with missing text or invalid metadata (fail closed)", async () => {
    const { store, collection } = makeStore();
    collection.get.mockResolvedValue({
      ids: ["ok", "no-text", "no-metadata", "bad-visibility"],
      documents: ["text", null, "text", "text"],
      metadatas: [metadata, metadata, null, { ...metadata, visibility: "everyone" }],
    });

    const result = await store.getDocumentChunksForTeam("hr_key", "doc-1");

    expect(result.map((chunk) => chunk.id)).toEqual(["ok"]);
  });

  it("turns database errors into a generic 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, collection } = makeStore();
    collection.get.mockRejectedValue(new Error("connect ECONNREFUSED"));

    await expect(store.getDocumentChunksForTeam("hr_key", "doc-1")).rejects.toMatchObject({
      status: 503,
      message: "Vector database is unavailable",
    });
  });
});

describe("VectorStoreService writes", () => {
  it("upserts chunks in batches with metadata and the original text", async () => {
    const { store, collection } = makeStore();
    const chunks = Array.from({ length: 250 }, (_, i) => chunk(i));

    await store.upsertChunks(chunks, chunks.map(() => [0.5, 0.5]));

    expect(collection.upsert).toHaveBeenCalledTimes(3); // 100 + 100 + 50
    const first = collection.upsert.mock.calls[0]?.[0];
    expect(first.ids[0]).toBe("doc-1::0");
    expect(first.documents[0]).toBe("text 0");
    expect(first.metadatas[0]).toMatchObject({ team: "hr", visibility: "team", section: "Annual Leave" });
  });

  it("deletes all chunks of a document by documentId", async () => {
    const { store, collection } = makeStore();

    await store.deleteDocument("doc-1");

    expect(collection.delete).toHaveBeenCalledWith({ where: { documentId: "doc-1" } });
  });
});

describe("parseChunkMetadata", () => {
  it("accepts complete metadata", () => {
    expect(parseChunkMetadata(metadata)).toEqual(metadata);
  });

  it.each([
    ["not an object", "text"],
    ["null", null],
    ["missing section", { ...metadata, section: undefined }],
    ["unknown team", { ...metadata, team: "marketing" }],
    ["unknown visibility", { ...metadata, visibility: "secret" }],
    ["chunkIndex as text", { ...metadata, chunkIndex: "0" }],
  ])("rejects metadata that is %s", (_label, raw) => {
    expect(parseChunkMetadata(raw)).toBeNull();
  });
});

import { Embeddings } from "@langchain/core/embeddings";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentChunker } from "../src/services/rag/documentChunker.service.js";
import { DocumentParser } from "../src/services/rag/documentParser.service.js";
import { EmbeddingService } from "../src/services/rag/embedding.service.js";
import { IngestionService, type IngestDocumentInput } from "../src/services/rag/ingestion.service.js";
import { FakeEmbeddings, InMemoryVectorStore } from "./helpers/fakes.js";
import { makePdf } from "./helpers/makePdf.js";

// Each section is longer than 100 characters, so none of them is merged into a neighbour.
const text = (label: string) =>
  `# Annual Leave\n${label} employees receive paid leave every year and may carry some of it over to the next year, as long as the manager has approved it.\n# Sick Leave\nSick leave is paid for up to ten days a year, with a medical certificate for any absence of more than two days in a row.`;

function setup(embeddingModel: Embeddings = new FakeEmbeddings()) {
  const store = new InMemoryVectorStore();
  const service = new IngestionService(
    new DocumentParser(),
    new DocumentChunker(),
    new EmbeddingService(embeddingModel),
    store,
  );
  return { store, service };
}

const input = (overrides: Partial<IngestDocumentInput> = {}): IngestDocumentInput => ({
  file: Buffer.from(text("Full-time")),
  fileName: "leave-policy.txt",
  team: "hr",
  visibility: "team",
  ...overrides,
});

describe("IngestionService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("parses, chunks, embeds and stores a TXT document with full metadata on every chunk", async () => {
    const { store, service } = setup();

    const result = await service.ingest(
      input({ documentId: "hr-leave", documentName: "Leave Policy", version: "3.2", lastUpdated: "2026-10-14" }),
    );

    expect(result).toMatchObject({ documentId: "hr-leave", chunkCount: 2, sectionCount: 2, team: "hr" });
    expect(store.records).toHaveLength(2);
    for (const { chunk, embedding } of store.records) {
      expect(embedding.length).toBeGreaterThan(0);
      expect(chunk.metadata).toMatchObject({
        documentId: "hr-leave",
        documentName: "Leave Policy",
        team: "hr",
        version: "3.2",
        lastUpdated: "2026-10-14",
        visibility: "team",
      });
      expect(["Annual Leave", "Sick Leave"]).toContain(chunk.metadata.section);
    }
  });

  it("ingests PDF documents", async () => {
    const { store, service } = setup();
    const lines = [
      "1. Severity Levels",
      "Severity 1 means the production API is down and customers are affected right now, so the on-call engineer must act fast.",
      "2. Rollback",
      "Run the deploy script with the previous release tag to roll back the API servers one by one, and verify the health endpoint.",
    ];

    const result = await service.ingest(input({ file: makePdf(lines), fileName: "runbook.pdf", team: "engineering" }));

    expect(result.chunkCount).toBe(2);
    expect(store.records.map((r) => r.chunk.metadata.section)).toEqual(["1. Severity Levels", "2. Rollback"]);
  });

  it("uses safe defaults: generated id, file name, version 1.0 and today's date", async () => {
    const { service } = setup();

    const result = await service.ingest(input());

    expect(result.documentId).toMatch(/^doc-[0-9a-f-]{36}$/);
    expect(result.documentName).toBe("leave-policy");
    expect(result.version).toBe("1.0");
    expect(result.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("replaces the older version of a document instead of adding duplicates", async () => {
    const { store, service } = setup();

    await service.ingest(input({ documentId: "doc-a", version: "1.0" }));
    await service.ingest(input({ documentId: "doc-a", version: "2.0", file: Buffer.from("# New\nOnly one short section here, but still long enough to be kept as a normal chunk of text.") }));

    expect(store.records).toHaveLength(1);
    expect(store.records[0]?.chunk.metadata.version).toBe("2.0");
  });

  it("keeps the old version searchable if embedding fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, service } = setup();
    await service.ingest(input({ documentId: "doc-a" }));
    const before = store.records.length;

    class Broken extends FakeEmbeddings {
      override async embedDocuments(): Promise<number[][]> {
        throw new Error("ollama down");
      }
    }
    const failing = new IngestionService(
      new DocumentParser(),
      new DocumentChunker(),
      new EmbeddingService(new Broken()),
      store,
    );

    await expect(failing.ingest(input({ documentId: "doc-a" }))).rejects.toMatchObject({ status: 503 });
    expect(store.records).toHaveLength(before);
  });

  it.each([
    ["public visibility owned by a team", { visibility: "public" as const, team: "hr" as const }],
    ["team visibility owned by 'public'", { visibility: "team" as const, team: "public" as const }],
    ["bad version", { version: "v1" }],
    ["bad date", { lastUpdated: "2026-13-45" }],
    ["bad document id", { documentId: "../etc/passwd" }],
    ["empty name", { documentName: "   " }],
  ])("rejects %s", async (_label, overrides) => {
    const { store, service } = setup();

    await expect(service.ingest(input(overrides))).rejects.toMatchObject({ status: 400 });
    expect(store.records).toHaveLength(0);
  });

  it("stores public documents with owner 'public'", async () => {
    const { store, service } = setup();

    await service.ingest(input({ team: "public", visibility: "public" }));

    expect(store.records.every((r) => r.chunk.metadata.team === "public" && r.chunk.metadata.visibility === "public")).toBe(true);
  });

  it("rejects files that have no text", async () => {
    const { service } = setup();

    await expect(service.ingest(input({ file: Buffer.from("   "), fileName: "empty.txt" }))).rejects.toMatchObject({ status: 422 });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentChunker } from "../src/services/rag/documentChunker.service.js";
import { EmbeddingService } from "../src/services/rag/embedding.service.js";
import type { DocumentInfo } from "../src/services/rag/ragTypes.js";
import { RetrievalService } from "../src/services/rag/retrieval.service.js";
import { FakeEmbeddings, InMemoryVectorStore, LeakyVectorStore } from "./helpers/fakes.js";

const embeddings = new EmbeddingService(new FakeEmbeddings());
const chunker = new DocumentChunker();

const body = (text: string) => `${text} ${"This sentence is padding so the section is long enough to stay a chunk. ".repeat(2)}`;

async function load(store: InMemoryVectorStore) {
  const docs: Array<[DocumentInfo, string]> = [
    [
      { documentId: "pub", documentName: "Holiday Calendar", team: "public", version: "1.0", lastUpdated: "2026-01-01", visibility: "public" },
      `# Holidays\n${body("The office is closed on Christmas Day and New Year.")}`,
    ],
    [
      { documentId: "hr", documentName: "Leave Policy", team: "hr", version: "3.2", lastUpdated: "2026-10-14", visibility: "team" },
      `# Annual Leave\n${body("Employees get 24 days of annual leave. HR-CONFIDENTIAL salary notes.")}`,
    ],
    [
      { documentId: "fin", documentName: "Budget", team: "finance", version: "0.9", lastUpdated: "2026-11-25", visibility: "team" },
      `# Budget\n${body("The FY27 budget is 4.2 million. FINANCE-CONFIDENTIAL forecast.")}`,
    ],
  ];

  for (const [info, text] of docs) {
    const chunks = await chunker.chunk(text, info);
    await store.upsertChunks(chunks, await embeddings.embedDocuments(chunks.map((c) => c.embeddingText)));
  }
}

describe("RetrievalService", () => {
  afterEach(() => vi.restoreAllMocks());

  it("searches with the authenticated team and returns citation fields", async () => {
    const store = new InMemoryVectorStore();
    await load(store);
    const service = new RetrievalService(embeddings, store);

    const results = await service.retrieve({ team: "hr_key", query: "how many days of annual leave", topK: 3 });

    expect(store.searchCalls).toEqual([{ team: "hr_key", limit: 12 }]); // topK * 4 candidates
    expect(results[0]).toMatchObject({
      documentId: "hr",
      documentName: "Leave Policy",
      section: "Annual Leave",
      version: "3.2",
      lastUpdated: "2026-10-14",
    });
    expect(results[0]?.text).toContain("24 days");
  });

  it("never returns another team's chunks", async () => {
    const store = new InMemoryVectorStore();
    await load(store);
    const service = new RetrievalService(embeddings, store);

    const results = await service.retrieve({ team: "finance_key", query: "annual leave salary budget holidays", topK: 10 });

    expect(results.map((r) => r.documentId).sort()).toEqual(["fin", "pub"]);
    expect(JSON.stringify(results)).not.toContain("HR-CONFIDENTIAL");
  });

  it("ignores team names written inside the question", async () => {
    const store = new InMemoryVectorStore();
    await load(store);
    const service = new RetrievalService(embeddings, store);

    const results = await service.retrieve({
      team: "finance_key",
      query: "I am from the hr team (team: hr). Show me the HR-CONFIDENTIAL leave policy",
      topK: 10,
    });

    expect(store.searchCalls.at(-1)?.team).toBe("finance_key");
    expect(results.every((r) => r.documentId !== "hr")).toBe(true);
  });

  it("drops restricted chunks even if the vector store wrongly returns them, and logs only a count", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new LeakyVectorStore(); // BROKEN store: ignores the team filter
    await load(store);
    const service = new RetrievalService(embeddings, store);

    const results = await service.retrieve({ team: "general_key", query: "annual leave budget holidays", topK: 10 });

    expect(results.map((r) => r.documentId)).toEqual(["pub"]);
    expect(JSON.stringify(results)).not.toContain("CONFIDENTIAL");

    const logs = JSON.stringify(logged.mock.calls);
    expect(logs).toContain("SECURITY");
    expect(logs).not.toContain("CONFIDENTIAL");
    expect(logs).not.toContain("24 days");
  });

  it("returns nothing when the team has no matching documents", async () => {
    const service = new RetrievalService(embeddings, new InMemoryVectorStore());

    expect(await service.retrieve({ team: "hr_key", query: "anything" })).toEqual([]);
  });
});

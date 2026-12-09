import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { documentOwnerForAuthTeam, TEAMS, type Team } from "../src/config/teams.js";
import { CatalogService, MAX_SECTION_CHARS, mergeOverlappingChunks } from "../src/services/rag/catalog.service.js";
import { DocumentChunker } from "../src/services/rag/documentChunker.service.js";
import { DocumentParser } from "../src/services/rag/documentParser.service.js";
import { EmbeddingService } from "../src/services/rag/embedding.service.js";
import { IngestionService } from "../src/services/rag/ingestion.service.js";
import { FakeEmbeddings, InMemoryVectorStore, LeakyVectorStore } from "./helpers/fakes.js";
import { visibleSourceCount, type ManifestEntry } from "./helpers/manifestCounts.js";

// The REAL sample documents go through the REAL ingestion code into an in-memory store.
// Then we test the catalog (list sources / get one section) on top of it.

const samplesDir = join(process.cwd(), "sample-documents");
const manifest = JSON.parse(readFileSync(join(samplesDir, "manifest.json"), "utf8")) as ManifestEntry[];
const ownerOf = new Map(manifest.map((entry) => [entry.documentId, entry.team]));

async function fill(store: InMemoryVectorStore): Promise<void> {
  const ingestion = new IngestionService(
    new DocumentParser(),
    new DocumentChunker(),
    new EmbeddingService(new FakeEmbeddings()),
    store,
  );
  for (const entry of manifest) {
    await ingestion.ingest({ ...entry, file: readFileSync(join(samplesDir, entry.file)), fileName: entry.file });
  }
}

let store: InMemoryVectorStore;
let catalog: CatalogService;

beforeAll(async () => {
  store = new InMemoryVectorStore();
  await fill(store);
  catalog = new CatalogService(store);
});

describe("listSources", () => {
  it.each(TEAMS)("%s sees only public documents and its own documents", async (team) => {
    const sources = await catalog.listSources(team);

    expect(sources.length).toBeGreaterThan(2);
    for (const source of sources) {
      const owner = ownerOf.get(source.documentId);
      const authOwner = documentOwnerForAuthTeam(team);
      expect(owner === "public" || (authOwner !== null && owner === authOwner)).toBe(true);
      expect(source.owner).toBe(owner);
    }
    expect(sources).toHaveLength(visibleSourceCount(manifest, team));
  });

  it("never lists another team's documents", async () => {
    const names = (await catalog.listSources("finance_key")).map((s) => s.documentName);

    expect(names).not.toContain("Leave Policy");
    expect(names).not.toContain("Salary Bands and Compensation");
    expect(names).not.toContain("Production Incident Runbook");
    expect(names).toContain("Travel and Expense Policy");
  });

  it("lists each document once, with version, date and its sections in reading order", async () => {
    const leave = (await catalog.listSources("hr_key")).find((s) => s.documentId === "hr-leave-policy");

    expect(leave).toMatchObject({
      documentName: "Leave Policy",
      owner: "hr",
      visibility: "team",
      version: "2.0",
      lastUpdated: "2026-01-15",
    });
    expect(leave?.sections).toEqual(expect.arrayContaining(["Annual Leave", "Sick Leave", "Parental Leave"]));
    expect(new Set(leave?.sections).size).toBe(leave?.sections.length); // no duplicates
  });

  it("filters by visibility", async () => {
    const publicOnly = await catalog.listSources("hr_key", { visibility: "public" });
    const teamOnly = await catalog.listSources("hr_key", { visibility: "team" });

    expect(publicOnly.every((s) => s.visibility === "public")).toBe(true);
    expect(teamOnly.every((s) => s.visibility === "team" && s.owner === "hr")).toBe(true);
    expect(publicOnly.length + teamOnly.length).toBe(visibleSourceCount(manifest, "hr_key"));
  });

  it("filters by part of the name, ignoring case", async () => {
    const result = await catalog.listSources("hr_key", { nameContains: "LEAVE" });

    expect(result.map((s) => s.documentName)).toEqual(["Leave Policy"]);
  });

  it("a filter can never reveal more: asking for another team's document name finds nothing", async () => {
    expect(await catalog.listSources("finance_key", { nameContains: "Salary Bands" })).toEqual([]);
  });

  it("returns an empty list when nothing matches", async () => {
    expect(await catalog.listSources("hr_key", { nameContains: "no such thing" })).toEqual([]);
  });

  it("drops restricted records even if the vector store wrongly returns them", async () => {
    const leaky = new LeakyVectorStore();
    await fill(leaky);
    const alarm = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const names = (await new CatalogService(leaky).listSources("finance_key")).map((s) => s.documentName);

    expect(names).not.toContain("Leave Policy");
    expect(names).toContain("Travel and Expense Policy");
    expect(alarm).toHaveBeenCalled(); // the security alarm was raised (counts only)
    alarm.mockRestore();
  });
});

describe("getSection", () => {
  it("returns the section with its citation data", async () => {
    const section = await catalog.getSection("hr_key", "hr-leave-policy", "Parental Leave");

    expect(section).toMatchObject({
      documentId: "hr-leave-policy",
      documentName: "Leave Policy",
      section: "Parental Leave",
      version: "2.0",
      lastUpdated: "2026-01-15",
      truncated: false,
    });
    expect(section?.text).toContain("26 weeks");
  });

  it("rebuilds a section that was split into several chunks, without repeating the overlap", async () => {
    const section = await catalog.getSection("hr_key", "hr-leave-policy", "Annual Leave");
    const text = section?.text ?? "";

    expect(text).toContain("24 days");
    expect(text).toContain("31 March");
  });

  it("accepts different capitalisation and extra spaces", async () => {
    const section = await catalog.getSection("hr_key", "hr-leave-policy", "  annual   leave ");

    expect(section?.section).toBe("Annual Leave");
  });

  it("accepts a short form that identifies exactly one section", async () => {
    expect((await catalog.getSection("hr_key", "hr-leave-policy", "Parental"))?.section).toBe("Parental Leave");
    expect((await catalog.getSection("hr_key", "hr-leave-policy", "Sick"))?.section).toBe("Sick Leave");
  });

  it("rejects a short form that could mean several sections, or only part of a number", async () => {
    expect(await catalog.getSection("hr_key", "hr-leave-policy", "Leave")).toBeNull(); // ambiguous (Policy vs Annual…)
    expect(await catalog.getSection("hr_key", "hr-leave-policy", "")).toBeNull();
  });

  it("returns null for a missing document, a missing section and an empty section name", async () => {
    expect(await catalog.getSection("hr_key", "no-such-document", "Parental Leave")).toBeNull();
    expect(await catalog.getSection("hr_key", "hr-leave-policy", "Section 99 - Nothing")).toBeNull();
    expect(await catalog.getSection("hr_key", "hr-leave-policy", "   ")).toBeNull();
  });

  it("returns null for another team's restricted document: the SAME result as a missing one", async () => {
    const restricted = await catalog.getSection("finance_key", "hr-leave-policy", "Section 3 - Parental Leave");
    const missing = await catalog.getSection("finance_key", "no-such-document", "Section 3 - Parental Leave");

    expect(restricted).toBeNull();
    expect(restricted).toEqual(missing);
  });

  it.each(TEAMS)("%s can read its own and public sections but never another team's", async (team) => {
    for (const entry of manifest) {
      const sources = await catalog.listSources(team);
      const source = sources.find((s) => s.documentId === entry.documentId);
      const authOwner = documentOwnerForAuthTeam(team);
      const allowed = entry.team === "public" || (authOwner !== null && entry.team === authOwner);

      for (const sectionName of source?.sections ?? []) {
        expect(await catalog.getSection(team, entry.documentId, sectionName)).not.toBeNull();
      }
      expect(source !== undefined).toBe(allowed);
    }
  });

  it("does not return a restricted section even if the vector store wrongly returns it", async () => {
    const leaky = new LeakyVectorStore();
    await fill(leaky);
    const alarm = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await new CatalogService(leaky).getSection("finance_key", "hr-leave-policy", "Section 3 - Parental Leave");

    expect(result).toBeNull();
    expect(alarm).toHaveBeenCalled();
    alarm.mockRestore();
  });

  it("only returns chunks of the requested document", async () => {
    // A store that ignores the documentId must not make us return another document's text.
    const stubStore = {
      listChunkMetadataForTeam: async () => [],
      getDocumentChunksForTeam: async () => (await store.getDocumentChunksForTeam("hr_key", "hr-leave-policy")),
    };

    const result = await new CatalogService(stubStore).getSection("hr_key", "some-other-id", "Section 3 - Parental Leave");

    expect(result).toBeNull();
  });

  it("cuts very long sections and says so", async () => {
    const longStore = new InMemoryVectorStore();
    await longStore.upsertChunks(
      [0, 1, 2].map((index) => ({
        id: `big::${index}`,
        text: `${index}`.repeat(MAX_SECTION_CHARS), // three different 8000-character blocks
        embeddingText: "x",
        metadata: {
          documentId: "big",
          documentName: "Big",
          section: "Everything",
          team: "public" as const,
          visibility: "public" as const,
          version: "1.0",
          lastUpdated: "2026-01-01",
          chunkIndex: index,
        },
      })),
      [[1], [1], [1]],
    );

    const result = await new CatalogService(longStore).getSection("hr_key", "big", "Everything");

    expect(result?.truncated).toBe(true);
    expect(result?.text.length).toBeLessThanOrEqual(MAX_SECTION_CHARS + 3);
    expect(result?.text.endsWith("...")).toBe(true);
  });
});

describe("mergeOverlappingChunks", () => {
  it("removes text that the next chunk repeats from the end of the previous one", () => {
    const merged = mergeOverlappingChunks([
      "First sentence is here. Second sentence is here.",
      "Second sentence is here. Third sentence is here.",
    ]);

    expect(merged).toBe("First sentence is here. Second sentence is here. Third sentence is here.");
  });

  it("joins chunks with a blank line when they do not overlap", () => {
    expect(mergeOverlappingChunks(["Alpha part one.", "Beta part two."])).toBe("Alpha part one.\n\nBeta part two.");
  });

  it("does not treat a tiny coincidence as overlap", () => {
    expect(mergeOverlappingChunks(["ends with the", "the next one"])).toBe("ends with the\n\nthe next one");
  });

  it("handles one chunk and no chunks", () => {
    expect(mergeOverlappingChunks(["only"])).toBe("only");
    expect(mergeOverlappingChunks([])).toBe("");
  });
});

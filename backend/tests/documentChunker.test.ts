import { describe, expect, it } from "vitest";
import { detectHeading, DocumentChunker } from "../src/services/rag/documentChunker.service.js";
import type { DocumentInfo } from "../src/services/rag/ragTypes.js";

const info: DocumentInfo = {
  documentId: "doc-1",
  documentName: "Test Policy",
  team: "hr",
  version: "2.1",
  lastUpdated: "2026-10-14",
  visibility: "team",
};

const filler = (words: number) => Array.from({ length: words }, (_, i) => `word${i}`).join(" ");

describe("detectHeading", () => {
  it.each([
    ["# Annual Leave", "Annual Leave"],
    ["### Deep Heading ###", "Deep Heading"],
    ["Section 2.1 - Annual Leave", "Section 2.1 - Annual Leave"],
    ["Chapter 3: Security", "Chapter 3: Security"],
    ["2. Annual Leave", "2. Annual Leave"],
    ["2.1 Annual Leave", "2.1 Annual Leave"],
    ["SALARY BANDS 2027", "SALARY BANDS 2027"],
  ])("recognises %j as a heading", (line, title) => {
    expect(detectHeading(line)?.title).toBe(title);
  });

  it("recognises an underlined title and consumes the underline", () => {
    expect(detectHeading("Annual Leave", "=========")).toEqual({ title: "Annual Leave", consumesNextLine: true });
  });

  it.each([
    "1. Submit the form before Friday.", // list item (ends like a sentence)
    "2. wait for approval", // lower-case start
    "3. Wait for approval from your manager and the finance team before you book any travel", // too long
    "Employees receive 24 days of leave.",
    "Classification: HR-CONFIDENTIAL (demo data)",
    "",
  ])("does not treat %j as a heading", (line) => {
    expect(detectHeading(line)).toBeNull();
  });
});

describe("DocumentChunker - sections", () => {
  const chunker = new DocumentChunker();

  it("splits text by headings and keeps each section's text together", async () => {
    const text = [
      "# Leave",
      `Annual leave details. ${filler(25)}`,
      "# Sick Leave",
      `Sick leave details. ${filler(25)}`,
    ].join("\n");

    const chunks = await chunker.chunk(text, info);

    expect(chunks.map((c) => c.metadata.section)).toEqual(["Leave", "Sick Leave"]);
    expect(chunks[0]?.text).toContain("Annual leave details");
    expect(chunks[0]?.text).not.toContain("Sick leave");
  });

  it("handles numbered, 'Section' and ALL CAPS headings in one document", async () => {
    const body = (label: string) => `${label} ${filler(25)}`;
    const text = ["1. Purpose", body("a"), "Section 2.1 - Rules", body("b"), "FINAL NOTES", body("c")].join("\n");

    const sections = chunker.splitIntoSections(text);
    expect(sections.map((s) => s.heading)).toEqual(["1. Purpose", "Section 2.1 - Rules", "FINAL NOTES"]);
  });

  it("falls back to one 'Overview' section when there are no headings", async () => {
    const chunks = await chunker.chunk(`just some text ${filler(30)}`, info);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.metadata.section).toBe("Overview");
  });

  it("merges a tiny title-only preamble into the next section instead of making its own chunk", async () => {
    const text = ["My Document Title", "# Real Section", `Content ${filler(30)}`].join("\n");
    const chunks = await chunker.chunk(text, info);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.metadata.section).toBe("Real Section");
    expect(chunks[0]?.text).toContain("My Document Title");
  });

  it("does not lose text when several tiny sections come last", () => {
    const text = [
      "# Big",
      `Content ${filler(30)}`,
      "# Tiny One",
      "short one",
      "# Tiny Two",
      "short two",
    ].join("\n");

    const [section] = chunker.splitIntoSections(text);

    expect(section?.heading).toBe("Big");
    expect(section?.body).toContain("short one");
    expect(section?.body).toContain("short two");
  });

  it("skips headings that have no text", async () => {
    const text = ["# Empty", "# Full", `Content ${filler(30)}`].join("\n");
    const chunks = await chunker.chunk(text, info);

    expect(chunks.map((c) => c.metadata.section)).toEqual(["Full"]);
  });
});

describe("DocumentChunker - size and overlap", () => {
  const chunker = new DocumentChunker({ chunkSize: 200, chunkOverlap: 40 });

  it("splits an oversized section into several chunks that respect the size limit", async () => {
    const text = `# Long Section\n${filler(120)}`;
    const chunks = await chunker.chunk(text, info);

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(200);
      expect(chunk.metadata.section).toBe("Long Section");
    }
  });

  it("repeats the end of each chunk at the start of the next one (overlap)", async () => {
    const chunks = await chunker.chunk(`# Long Section\n${filler(120)}`, info);

    for (let i = 1; i < chunks.length; i++) {
      const startOfNext = chunks[i]?.text.slice(0, 12) ?? "";
      expect(chunks[i - 1]?.text).toContain(startOfNext);
    }
  });

  // Length of the longest piece of text that ends one chunk and starts the next.
  const overlapLength = (previous: string, next: string) => {
    for (let length = Math.min(previous.length, next.length); length > 0; length--) {
      if (previous.endsWith(next.slice(0, length))) return length;
    }
    return 0;
  };

  const sentences = Array.from(
    { length: 30 },
    (_, i) => `This is sentence number ${i + 1} about the leave policy.`,
  );

  it("overlaps sentence text: every chunk starts with the end of the previous one, within the overlap limit", async () => {
    const sentenceChunker = new DocumentChunker({ chunkSize: 300, chunkOverlap: 110 });
    const chunks = await sentenceChunker.chunk(`# Policy\n${sentences.join(" ")}`, info);

    expect(chunks.length).toBeGreaterThan(3);
    for (let i = 1; i < chunks.length; i++) {
      const overlap = overlapLength(chunks[i - 1]?.text ?? "", chunks[i]?.text ?? "");
      expect(overlap).toBeGreaterThan(0);
      expect(overlap).toBeLessThanOrEqual(110);
      expect(chunks[i]?.text.length).toBeLessThanOrEqual(300);
    }
  });

  it("aligns the overlap to whole sentences and loses no sentence", async () => {
    const sentenceChunker = new DocumentChunker({ chunkSize: 300, chunkOverlap: 110 });
    const chunks = await sentenceChunker.chunk(`# Policy\n${sentences.join(" ")}`, info);

    // Every chunk begins at the start of a sentence (not in the middle of one)...
    for (const chunk of chunks) {
      expect(chunk.text).toMatch(/^This is sentence number \d+/);
    }
    // ...and every sentence appears in at least one chunk.
    const all = chunks.map((c) => c.text).join(" ");
    for (const sentence of sentences) {
      expect(all).toContain(sentence);
    }
  });

  it("keeps paragraph breaks inside a chunk", async () => {
    const sentenceChunker = new DocumentChunker({ chunkSize: 300, chunkOverlap: 60 });
    const text = `# Policy\n${sentences.slice(0, 3).join(" ")}\n\n${sentences.slice(3, 6).join(" ")}`;
    const chunks = await sentenceChunker.chunk(text, info);

    expect(chunks.map((c) => c.text).join("\n")).toContain("\n\n");
  });

  it("still overlaps when a single sentence is longer than the overlap", async () => {
    const longSentenceChunker = new DocumentChunker({ chunkSize: 250, chunkOverlap: 40 });
    const longSentence = `${Array.from({ length: 60 }, (_, i) => `term${i}`).join(" ")}.`;
    const chunks = await longSentenceChunker.chunk(`# Policy\n${longSentence}`, info);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.text.length <= 250)).toBe(true);
    expect(overlapLength(chunks[0]?.text ?? "", chunks[1]?.text ?? "")).toBeGreaterThan(0);
  });

  it("does not overlap across different sections", async () => {
    const text = [`# One`, `alpha ${filler(30)}`, `# Two`, `beta ${filler(30)}`].join("\n");
    const chunks = await chunker.chunk(text, info);

    expect(chunks[1]?.text).not.toContain("alpha");
  });

  it("rejects an overlap that is not smaller than the chunk size", () => {
    expect(() => new DocumentChunker({ chunkSize: 100, chunkOverlap: 100 })).toThrow();
  });
});

describe("DocumentChunker - metadata", () => {
  it("attaches all required metadata to every chunk", async () => {
    const chunker = new DocumentChunker({ chunkSize: 200, chunkOverlap: 40 });
    const chunks = await chunker.chunk(`# A\n${filler(80)}\n# B\n${filler(30)}`, info);

    expect(chunks.length).toBeGreaterThan(2);
    chunks.forEach((chunk, index) => {
      expect(chunk.id).toBe(`doc-1::${index}`);
      expect(chunk.metadata).toMatchObject({
        documentId: "doc-1",
        documentName: "Test Policy",
        team: "hr",
        version: "2.1",
        lastUpdated: "2026-10-14",
        visibility: "team",
        chunkIndex: index,
      });
      expect(chunk.metadata.section).toMatch(/^[AB]$/);
    });
  });

  it("embeds the document name and section together with the text, but stores only the text for citations", async () => {
    const [chunk] = await new DocumentChunker().chunk(`# Annual Leave\n${filler(30)}`, info);

    expect(chunk?.embeddingText.startsWith("Test Policy | Annual Leave\n")).toBe(true);
    expect(chunk?.text.startsWith("word0")).toBe(true);
  });
});

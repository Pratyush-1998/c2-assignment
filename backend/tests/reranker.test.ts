import { describe, expect, it } from "vitest";
import type { VectorSearchHit } from "../src/services/rag/ragTypes.js";
import { rerank, stem, tokenize } from "../src/services/rag/reranker.js";

function hit(id: string, similarity: number, text: string, section = "Overview", documentName = "Handbook"): VectorSearchHit {
  return {
    id,
    text,
    similarity,
    metadata: {
      documentId: id,
      documentName,
      section,
      team: "hr",
      version: "1.0",
      lastUpdated: "2026-01-01",
      visibility: "team",
      chunkIndex: 0,
    },
  };
}

describe("tokenize", () => {
  it("lower-cases, drops stop words and punctuation, and applies light stemming", () => {
    expect(tokenize("How many DAYS of leave, do I get?")).toEqual(["many", "day", "leav", "get"]);
  });
});

describe("stem", () => {
  it.each([
    ["days", "day"],
    ["carried", "carry"],
    ["carries", "carry"],
    ["approved", "approv"],
    ["approve", "approv"],
    ["claims", "claim"],
    ["reimbursing", "reimburs"],
    ["reimburse", "reimburs"],
    ["class", "class"], // "ss" is not a plural
    ["api", "api"], // short words are left alone
  ])("stems %s to %s", (word, expected) => {
    expect(stem(word)).toBe(expected);
  });

  it("gives different forms of a word the same stem", () => {
    expect(stem("carried")).toBe(stem("carry"));
    expect(stem("approved")).toBe(stem("approve"));
    expect(stem("leaves")).toBe(stem("leave"));
  });
});

describe("rerank", () => {
  it("promotes a chunk that contains the query's keywords over a slightly more similar but off-topic chunk", () => {
    const offTopic = hit("a", 0.7, "Our mission is to build great products for customers around the world.");
    const relevant = hit(
      "b",
      0.66,
      "Unused annual leave can be carried over, up to a maximum of 5 days.",
      "Section 2.1 - Annual Leave",
    );

    const result = rerank("how many leave days can I carry over", [offTopic, relevant], 2);

    expect(result.map((r) => r.documentId)).toEqual(["b", "a"]);
  });

  it("counts matches in the section title (e.g. 'Parental Leave')", () => {
    const body = "Eligible employees receive paid time away from work after a birth or adoption.";
    const titled = hit("titled", 0.6, body, "Parental Leave");
    const plain = hit("plain", 0.6, body, "General Rules");

    const result = rerank("parental leave", [plain, titled], 2);

    expect(result[0]?.documentId).toBe("titled");
  });

  it("keeps the vector order when no keywords match", () => {
    const hits = [hit("low", 0.5, "alpha beta"), hit("high", 0.8, "gamma delta")];

    expect(rerank("zzz qqq", hits, 2).map((r) => r.documentId)).toEqual(["high", "low"]);
  });

  it("returns at most topK results and scores between 0 and 1", () => {
    const hits = Array.from({ length: 8 }, (_, i) => hit(`h${i}`, 0.5 + i / 20, `text about leave ${i}`));
    const result = rerank("leave", hits, 3);

    expect(result).toHaveLength(3);
    for (const r of result) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(1);
    }
    expect(result.map((r) => r.score)).toEqual([...result.map((r) => r.score)].sort((a, b) => b - a));
  });

  it("returns citation fields for every result", () => {
    const [result] = rerank("leave", [hit("x", 0.9, "Annual leave text", "Annual Leave", "Leave Policy")], 1);

    expect(result).toMatchObject({
      documentId: "x",
      documentName: "Leave Policy",
      section: "Annual Leave",
      version: "1.0",
      lastUpdated: "2026-01-01",
      text: "Annual leave text",
      similarity: 0.9,
    });
  });

  it("handles no candidates and an empty query", () => {
    expect(rerank("leave", [], 5)).toEqual([]);
    expect(rerank("the of", [hit("a", 0.4, "text")], 5)).toHaveLength(1);
  });
});

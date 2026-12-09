import { describe, expect, it } from "vitest";
import { groundAnswer } from "../src/agents/answerGrounding.js";
import { makeChunk } from "./helpers/fakeLlm.js";

const leave = makeChunk({ text: "Employees get 24 days of annual leave. Up to 5 days can be carried over." });
const budget = makeChunk({
  documentId: "fin-budget",
  documentName: "FY27 Budget",
  section: "Travel",
  version: "1.4",
  text: "The travel budget is $12,500.50 per quarter.",
});

describe("groundAnswer", () => {
  it("accepts a cited answer and builds citations from stored metadata", () => {
    const result = groundAnswer("You get 24 days of annual leave [1].", [leave, budget]);

    expect(result?.content).toBe("You get 24 days of annual leave [1].");
    expect(result?.citations).toEqual([
      {
        id: 1,
        documentId: "hr-leave-policy",
        documentName: "Employee Leave Policy",
        section: "Section 2.1 - Annual Leave",
        version: "3.2",
        lastUpdated: "2026-10-14",
        excerpt: leave.text,
      },
    ]);
  });

  it("renumbers citations in order of first use and only lists passages that were cited", () => {
    const third = makeChunk({ documentName: "Third", text: "Third passage, 7 steps." });
    const result = groundAnswer("The budget is $12,500.50 [2]. Leave is 24 days [1][2].", [leave, budget, third]);

    expect(result?.content).toBe("The budget is $12,500.50 [1]. Leave is 24 days [2][1].");
    expect(result?.citations.map((c) => [c.id, c.documentName])).toEqual([
      [1, "FY27 Budget"],
      [2, "Employee Leave Policy"],
    ]);
  });

  it("understands [1, 2] lists", () => {
    const result = groundAnswer("Leave is 24 days and the budget is $12,500.50 [1, 2].", [leave, budget]);

    expect(result?.content).toBe("Leave is 24 days and the budget is $12,500.50 [1][2].");
    expect(result?.citations).toHaveLength(2);
  });

  it("removes markers that point at passages that do not exist, and rejects answers with no real marker", () => {
    expect(groundAnswer("Leave is 24 days [1][9].", [leave])?.content).toBe("Leave is 24 days [1].");
    expect(groundAnswer("Leave is 24 days [9].", [leave])).toBeNull();
    expect(groundAnswer("Leave is 24 days [0].", [leave])).toBeNull();
  });

  it("rejects an answer without any citation", () => {
    expect(groundAnswer("You get 24 days of annual leave.", [leave])).toBeNull();
  });

  it("rejects numbers that are not in the passages", () => {
    expect(groundAnswer("You get 30 days of annual leave [1].", [leave])).toBeNull();
    expect(groundAnswer("The budget is $12,500.75 [2].", [leave, budget])).toBeNull();
  });

  it("allows numbers that appear in the passage's section title or document name", () => {
    const result = groundAnswer("According to Section 2.1, you get 24 days [1].", [leave]);

    expect(result).not.toBeNull();
  });

  it("rejects an answer that is only citation markers or a bare number", () => {
    expect(groundAnswer("[1]", [leave])).toBeNull();
    expect(groundAnswer("[1] 24", [leave])).toBeNull();
    expect(groundAnswer("24 days [1]", [leave])).not.toBeNull();
  });

  it("matches numbers written with thousands separators", () => {
    expect(groundAnswer("The travel budget is $12500.50 per quarter [1].", [budget])).not.toBeNull();
  });

  it("ignores list numbering such as '1. '", () => {
    const result = groundAnswer("1. Leave is 24 days [1].\n2. Carry-over is 5 days [1].", [leave]);

    expect(result).not.toBeNull();
  });

  it.each([
    "I don't know based on the available knowledge sources.",
    "I don\u2019t know based on the available knowledge sources.",
    "I DON'T KNOW BASED ON THE AVAILABLE KNOWLEDGE SOURCES",
    "Leave is 24 days [1]. I don't know based on the available knowledge sources.",
    "",
    "   ",
  ])("rejects a draft that says it does not know or is empty: %j", (draft) => {
    expect(groundAnswer(draft, [leave])).toBeNull();
  });

  it("never copies document names or versions from the model's own words", () => {
    const result = groundAnswer("Per the 'Secret Handbook' you get 24 days [1].", [leave]);

    expect(result?.citations[0]?.documentName).toBe("Employee Leave Policy");
    expect(result?.citations[0]?.version).toBe("3.2");
  });

  it("shortens long excerpts", () => {
    const long = makeChunk({ text: `Leave is 24 days. ${"x".repeat(500)}` });
    const result = groundAnswer("Leave is 24 days [1].", [long]);

    expect(result?.citations[0]?.excerpt.length).toBeLessThan(310);
    expect(result?.citations[0]?.excerpt.endsWith("...")).toBe(true);
  });
});

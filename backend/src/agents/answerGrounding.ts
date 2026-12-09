import type { RetrievedChunk } from "../services/rag/ragTypes.js";
import { EXCERPT_LENGTH, NO_ANSWER_TEXT } from "./agentConfig.js";
import type { Citation } from "./agentState.js";

// GROUNDING CHECK: plain code (no language model) that decides whether a draft answer may be shown.
// A draft passes only if
//   1. it is not the "I don't know" text,
//   2. it cites at least one passage that really exists (citation markers like [1]), and
//   3. every number in it appears in the passages (catches invented figures like "30 days").
// Citations are then built from the passage metadata, so document names, sections and
// versions always come from our database, never from the model's own words.

export interface GroundedAnswer {
  content: string;
  citations: Citation[];
}

const MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g; // matches [1] and [1, 2]
const NUMBER = /\d+(?:\.\d+)?/g;
const MIN_ANSWER_WORDS = 2;

// "I don't know" in any casing, with plain or curly apostrophes.
function mentionsNoAnswer(text: string): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
  return normalize(text).includes(normalize(NO_ANSWER_TEXT).replace(/\.$/, ""));
}

// Numbers as plain tokens: "$12,500.50" -> ["12500.50"]. Commas inside numbers are removed.
function extractNumbers(text: string): string[] {
  return text.replace(/(?<=\d),(?=\d)/g, "").match(NUMBER) ?? [];
}

export function groundAnswer(draft: string, chunks: RetrievedChunk[]): GroundedAnswer | null {
  const text = draft.trim();
  if (text === "" || mentionsNoAnswer(text)) return null;

  // Step 1: keep only citation markers that point at a real passage, and remember the order.
  const firstSeen: number[] = []; // original passage numbers, in order of first citation
  const withValidMarkers = text.replace(MARKER, (_whole, list: string) => {
    const valid = list
      .split(",")
      .map((part) => Number(part.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= chunks.length);
    for (const n of valid) if (!firstSeen.includes(n)) firstSeen.push(n);
    return valid.map((n) => `[${n}]`).join("");
  });
  if (firstSeen.length === 0) return null; // no real citation = not supported by a document

  // The text itself must say something: "[1]" or "[1] 24" is not an answer.
  const words = withValidMarkers.replace(MARKER, " ").match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < MIN_ANSWER_WORDS) return null;

  // Step 2: every number in the answer must come from the passages.
  // The document name and section title count too: the model sees them next to each passage,
  // and they come from the documents, e.g. "According to Section 2.1 ...".
  const allowedNumbers = new Set(
    extractNumbers(chunks.map((chunk) => `${chunk.documentName}\n${chunk.section}\n${chunk.text}`).join("\n")),
  );
  const withoutMarkers = withValidMarkers.replace(MARKER, "").replace(/^\s*\d+[.)]\s/gm, ""); // also drop list numbering "1. "
  if (extractNumbers(withoutMarkers).some((n) => !allowedNumbers.has(n))) return null;

  // Step 3: renumber so the answer reads [1], [2]... in order, and build the citations.
  const newNumber = new Map(firstSeen.map((original, index) => [original, index + 1]));
  const content = withValidMarkers.replace(/\[(\d+)\]/g, (_whole, original: string) => `[${newNumber.get(Number(original))}]`);

  const citations = firstSeen.map((original, index): Citation => {
    const chunk = chunks[original - 1] as RetrievedChunk; // safe: validated above
    return {
      id: index + 1,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      section: chunk.section,
      version: chunk.version,
      lastUpdated: chunk.lastUpdated,
      excerpt: chunk.text.length > EXCERPT_LENGTH ? `${chunk.text.slice(0, EXCERPT_LENGTH).trimEnd()}...` : chunk.text,
    };
  });

  return { content, citations };
}

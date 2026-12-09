import type { RetrievedChunk, VectorSearchHit } from "./ragTypes.js";

// RERANKING: improves the order of search results.
//
// Why? Vector search finds text with a similar MEANING, but it is fuzzy: a chunk can score high
// without containing the exact words the user asked about (e.g. "carry over" vs "carry-forward",
// product names, numbers). So we first fetch MORE candidates than we need, then re-score them by
// combining two signals:
//
//   1. semantic score  = vector similarity from ChromaDB
//   2. keyword score   = BM25 (the classic keyword ranking formula) computed over the candidates,
//                        where matches in the section title and document name count extra
//
// This "hybrid" reranker runs locally with no extra model. If you later want a cross-encoder
// reranker, replace the `rerank` function; its inputs and outputs stay the same.

// Semantic similarity is the main signal; keywords adjust the order. On our 16-question sample
// set (real Ollama + ChromaDB) this gave 15/16 correct top results versus 13-14/16 for vector
// search alone. Re-check these numbers if you change the embedding model or the documents.
const SEMANTIC_WEIGHT = 0.7;
const KEYWORD_WEIGHT = 0.3;
const BM25_K1 = 1.2;
const BM25_B = 0.75;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from", "how", "i", "in",
  "is", "it", "me", "my", "of", "on", "or", "our", "should", "that", "the", "to", "was", "we", "what",
  "when", "where", "which", "who", "will", "with", "you", "your",
]);

// A very small stemmer so different forms of a word match: days/day, carried/carry,
// approved/approve, claims/claim. (It is not a full stemmer; it only needs to be consistent.)
export function stem(word: string): string {
  let result = word;

  if (result.length > 4 && result.endsWith("ies")) result = `${result.slice(0, -3)}y`;
  else if (result.length > 4 && result.endsWith("ied")) result = `${result.slice(0, -3)}y`;
  else if (result.length > 5 && result.endsWith("ing")) result = result.slice(0, -3);
  else if (result.length > 4 && result.endsWith("ed")) result = result.slice(0, -2);
  else if (result.length > 3 && result.endsWith("s") && !result.endsWith("ss")) result = result.slice(0, -1);

  // "approve" and "approved" must end up the same.
  if (result.length > 3 && result.endsWith("e")) result = result.slice(0, -1);

  return result;
}

export function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

  return words.filter((word) => !STOP_WORDS.has(word)).map(stem);
}

// BM25 score of every hit for the query. Higher = more keyword matches.
function keywordScores(query: string, hits: VectorSearchHit[]): number[] {
  const queryTerms = [...new Set(tokenize(query))];
  if (queryTerms.length === 0 || hits.length === 0) return hits.map(() => 0);

  // Section title and document name count extra: repeating them makes them more important.
  const documents = hits.map((hit) => [
    ...tokenize(hit.text),
    ...tokenize(hit.metadata.section),
    ...tokenize(hit.metadata.section),
    ...tokenize(hit.metadata.documentName),
  ]);

  const averageLength = documents.reduce((sum, doc) => sum + doc.length, 0) / documents.length || 1;

  return documents.map((doc) => {
    const counts = new Map<string, number>();
    for (const term of doc) counts.set(term, (counts.get(term) ?? 0) + 1);

    let score = 0;
    for (const term of queryTerms) {
      const frequency = counts.get(term) ?? 0;
      if (frequency === 0) continue;

      const docsWithTerm = documents.filter((d) => d.includes(term)).length;
      const idf = Math.log(1 + (documents.length - docsWithTerm + 0.5) / (docsWithTerm + 0.5));
      const lengthNorm = 1 - BM25_B + BM25_B * (doc.length / averageLength);
      score += idf * ((frequency * (BM25_K1 + 1)) / (frequency + BM25_K1 * lengthNorm));
    }
    return score;
  });
}

// BM25 scores have no fixed range, so we scale them to 0..1 (best candidate = 1).
// Vector similarity is already 0..1, so it is used as it is. (We do NOT stretch it with min-max
// scaling: that would turn a tiny similarity gap into a huge one.)
function scaleToMax(values: number[]): number[] {
  const max = Math.max(...values);
  return max > 0 ? values.map((value) => value / max) : values.map(() => 0);
}

export interface RerankWeights {
  semanticWeight?: number;
  keywordWeight?: number;
}

export function rerank(
  query: string,
  hits: VectorSearchHit[],
  topK: number,
  weights: RerankWeights = {},
): RetrievedChunk[] {
  if (hits.length === 0) return [];

  const semanticWeight = weights.semanticWeight ?? SEMANTIC_WEIGHT;
  const keywordWeight = weights.keywordWeight ?? KEYWORD_WEIGHT;
  const semantic = hits.map((hit) => hit.similarity);
  const keyword = scaleToMax(keywordScores(query, hits));

  return hits
    .map((hit, i) => ({
      documentId: hit.metadata.documentId,
      documentName: hit.metadata.documentName,
      section: hit.metadata.section,
      version: hit.metadata.version,
      lastUpdated: hit.metadata.lastUpdated,
      text: hit.text,
      similarity: hit.similarity,
      score: semanticWeight * (semantic[i] ?? 0) + keywordWeight * (keyword[i] ?? 0),
    }))
    .sort((a, b) => b.score - a.score || b.similarity - a.similarity)
    .slice(0, topK);
}

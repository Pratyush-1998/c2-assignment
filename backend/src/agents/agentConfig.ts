// Settings and fixed texts for the knowledge agent, in one place.

// The exact sentence required when the documents do not contain an answer.
export const NO_ANSWER_TEXT = "I don't know based on the available knowledge sources.";

// Shown for greetings and thanks. It states no company facts, so it needs no citation.
export const SMALL_TALK_TEXT =
  "Hello! Ask me a question about the company's policies or documents and I will answer from the knowledge sources you can access.";

// The query may be rewritten at most this many times. This number is checked in CODE (see
// routeAfterRelevanceCheck), the language model cannot change it.
export const MAX_REWRITES = 1;

// How many chunks each search returns.
export const SEARCH_TOP_K = 5;

// A chunk whose vector similarity is below this is treated as "not about this question" before
// the language model even looks at it. Measured with nomic-embed-text on the sample documents:
// clearly unrelated questions top out around 0.50-0.62, and real matches start around 0.62.
// So this is only a rough first filter; the model-based check in checkRelevance does the fine work.
// Re-measure it if you change the embedding model.
export const MIN_SIMILARITY = 0.6;

// Longest search query we accept from the rewriting step.
export const MAX_SEARCH_QUERY_LENGTH = 200;

// How much of a chunk is shown as the citation excerpt.
export const EXCERPT_LENGTH = 300;

// LangGraph stops a run after this many steps. A safety net on top of MAX_REWRITES: the graph
// has no way to loop forever.
export const GRAPH_STEP_LIMIT = 25;

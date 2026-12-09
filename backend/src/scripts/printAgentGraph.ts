import { buildKnowledgeGraph } from "../agents/knowledgeAgent.js";

// Prints the agent's graph as a Mermaid diagram, generated from the real code so it can never
// drift out of date.  Run:  npm run agent:diagram
// (Paste the output into https://mermaid.live or a Markdown ```mermaid block.)
//
// The graph is built with stand-in services that are never called, so no Ollama or ChromaDB is needed.

const neverCalled = async (): Promise<never> => {
  throw new Error("Not used when printing the diagram");
};

const graph = buildKnowledgeGraph({
  llm: { complete: neverCalled },
  retrieval: { retrieve: neverCalled },
});

console.log(graph.getGraph().drawMermaid());

# agents/

The **LangGraph knowledge agent**: answers an employee's question using only the documents their team may read.
See the "AI agent" section of the root `README.md` for the diagram and a plain-language tour of every node.

| File | Job |
|---|---|
| `knowledgeAgent.ts` | Builds the graph (nodes + edges) and the `KnowledgeAgent` class. The 3 conditional-edge functions live here |
| `agentState.ts` | The graph state ("notebook"), its types, and `requireTeam` |
| `agentConfig.ts` | Fixed texts and limits (`NO_ANSWER_TEXT`, `MAX_REWRITES`, `MIN_SIMILARITY`...) |
| `prompts.ts` | Every instruction given to the model, in one place |
| `answerGrounding.ts` | Plain-code check that a draft answer is cited and supported, and builds the citations |
| `parseModelJson.ts` | Safely reads JSON out of a model reply |
| `nodes/` | One file per node |
| `index.ts` | `getKnowledgeAgent()`: builds the agent once with Ollama and the retrieval service |

Rules for changing this folder: the team must never be added to a prompt or to the graph input,
and every answer must still pass `verifyAnswer` before it is returned.

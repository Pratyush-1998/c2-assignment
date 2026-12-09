# Architecture: Secure Knowledge Assistant

The whole system in one picture. Read it from left to right: a question goes in, an answer with citations comes out.
The important idea: **the team is decided once, by the API key, and retrieval is filtered by that team before any model sees text.**

```mermaid
flowchart LR
    UI["React UI<br/>(or any HTTP client / MCP client)"]
    API["Express API<br/>POST /ask"]
    AUTH["Authentication<br/>x-api-key to team<br/>+ rate limit"]
    AGENT["LangGraph agent<br/>route, retrieve, check,<br/>rewrite once, answer"]
    RET["Retrieval service<br/>team filter + re-check<br/>+ rerank"]
    CHROMA[("ChromaDB<br/>chunks + team metadata")]
    LLM["LLM (Ollama llama3.2)<br/>writes the answer from<br/>authorized passages only"]
    ANS["Answer with citations<br/>or 'I don't know'"]

    UI -->|"question + API key"| API
    API --> AUTH
    AUTH -->|"team (from the key only)"| AGENT
    AGENT -->|"question + team"| RET
    RET -->|"search WITH team filter"| CHROMA
    CHROMA -->|"authorized chunks only"| RET
    RET -->|"authorized passages"| AGENT
    AGENT -->|"passages + question"| LLM
    LLM -->|"draft answer"| AGENT
    AGENT -->|"verified, with citations"| ANS
    ANS --> API
    API -->|"JSON"| UI
```

> Status: the React chat page calls `POST /ask`; other dashboard areas may still use mock data for lists and uploads.

## The same flow as a sequence

```mermaid
sequenceDiagram
    autonumber
    participant C as Client (UI, curl, MCP)
    participant A as Express API
    participant K as Auth + rate limit
    participant G as LangGraph agent
    participant R as Retrieval service
    participant V as ChromaDB
    participant L as Ollama LLM

    C->>A: POST /ask {question} + x-api-key
    A->>K: check key, count request
    K-->>A: team (or 401 / 429)
    A->>G: question + team
    G->>R: retrieve(question, team)
    R->>V: vector search WITH team filter
    V-->>R: authorized chunks only
    R-->>G: top passages (re-checked, reranked)
    G->>L: are these relevant? (passages only)
    alt weak match and no rewrite used yet
        G->>L: rewrite the search query (once)
        G->>R: retrieve again
    end
    G->>L: answer using only these passages
    L-->>G: draft with [1] [2] markers
    G->>G: verify (citation present, numbers grounded)
    G-->>A: answer + citations, or "I don't know"
    A-->>C: 200 {answer, citations} or 404 {"I don't know"}
```

## Components and where they live

| Box | Code | Job |
|---|---|---|
| Express API | `backend/src/app.ts`, `routes/`, `controllers/` | HTTP, validation, error handling |
| Authentication | `middleware/authenticate.ts`, `services/apiKey.service.ts` | API key to team; the only source of the team |
| Rate limit | `middleware/rateLimit.ts` | 10 questions per team per minute, wrong keys per IP |
| LangGraph agent | `backend/src/agents/` | Routing, relevance check, one rewrite, answer, verification |
| Retrieval | `services/rag/retrieval.service.ts`, `reranker.ts` | Team-filtered search, second access check, rerank |
| ChromaDB | `services/rag/vectorStore.service.ts` | Stores chunks + metadata (`team`, `visibility`, section, version) |
| LLM / embeddings | `services/llm.service.ts`, `services/rag/embedding.service.ts` | Ollama: `llama3.2` (chat), `nomic-embed-text` (embeddings) |
| MCP server | `backend/src/mcp/` | Same retrieval and rules for Claude Desktop (3 read-only tools) |
| Audit log | `utils/auditLog.ts`, `middleware/auditLogger.ts` | One sanitized line per API call or tool call |

## Docker view

```mermaid
flowchart LR
    user(("You")) -->|"127.0.0.1:5173"| frontend["frontend (nginx)"]
    user -->|"127.0.0.1:4000"| backend["backend (Express)"]
    subgraph data ["data network (no host ports)"]
        backend --> chromadb[("chromadb")]
        backend --> ollama["ollama"]
        pull["ollama-pull (one-time)"] --> ollama
        ingest["ingest (one-time)"] --> chromadb
        ingest --> ollama
    end
```

# Secure Knowledge Assistant

A private AI assistant that answers employees' questions **only from the documents their own team is allowed to read**, and
shows where every answer comes from. It runs entirely on your own machine: the language model (Ollama) and the vector
database (ChromaDB) are local, so no document ever leaves your computer.

**Quick links:** [Installation](#7-installation) · [Docker](#9-docker-setup) · [API](#10-api-documentation) ·
[MCP](#11-mcp-configuration) · [Security](#13-security-implementation) · [Tests](#14-testing-instructions) ·
[Evaluation report](docs/evaluation-report.md) · [Demo script](docs/demo-script.md)

## Contents

1. [Project overview](#1-project-overview)
2. [Problem statement](#2-problem-statement)
3. [Features](#3-features)
4. [Tech stack](#4-tech-stack)
5. [System architecture](#5-system-architecture)
6. [Folder structure](#6-folder-structure)
7. [Installation](#7-installation)
8. [Environment variables](#8-environment-variable-configuration)
9. [Docker setup](#9-docker-setup)
10. [API documentation](#10-api-documentation)
11. [MCP configuration](#11-mcp-configuration)
12. [Sample API requests](#12-sample-api-requests)
13. [Security implementation](#13-security-implementation)
14. [Testing instructions](#14-testing-instructions)
15. [Evaluation results](#15-evaluation-results) · [Known limitations](#16-known-limitations)

---

## 1. Project overview

Secure Knowledge Assistant is a **Retrieval-Augmented Generation (RAG)** system for a company with three teams (**HR, Finance,
Engineering**) and some **public** documents. An employee asks a question in plain language. The system:

1. identifies the team from the employee's **API key**,
2. searches **only** the documents that team may read,
3. asks a local language model to write an answer **using only the passages it found**,
4. returns the answer with **citations** (document name, section, version),
5. says **"I don't know based on the available knowledge sources."** when the documents do not contain the answer.

There are two ways to use it: a **REST API** (`POST /ask`) and an **MCP server** (so tools such as Claude Desktop can search
the same documents). Both use the same security rules.

## 2. Problem statement

Company knowledge is spread over many documents, and some of it is confidential (salary bands, budgets, incident runbooks).
A normal AI chatbot has three problems here:

| Problem | How this project handles it |
|---|---|
| **Leaks**: if confidential text is put in a prompt, the model may repeat it to the wrong person. | Restricted text is **never retrieved** for the wrong team. The permission check happens in code, in the retrieval layer, before any model sees anything. The model is never trusted to "hide" something. |
| **Made-up answers** (hallucinations). | The model may only use the retrieved passages. Code then rejects drafts that have no citation, say "I don't know", or contain a number that is not in the passages. |
| **Privacy**: cloud models receive your documents. | The model (Ollama) and the vector database (ChromaDB) run locally. |

## 3. Features

- **Web login** (`/login`: role + passcode) and **API-key** auth for four teams (HR, Finance, Engineering, General staff) with team-based authorization.
- Document ingestion for **PDF and TXT**: parse, split into sections and chunks, embed, store in ChromaDB with team metadata.
- Retrieval with the **team filter applied inside the database query**, a second access check, and hybrid reranking (70 % vector + 30 % keyword).
- A **LangGraph agent** with separate nodes for routing, retrieval, relevance checking, query rewriting (at most **once**) and answer generation.
- **Citations** on every answer, built from stored metadata (never from the model's text).
- Exact **"I don't know"** answer for unsupported questions. Restricted and nonexistent content look identical.
- `POST /ask` REST API with request validation, error handling, **rate limiting**, OpenAPI spec and a Postman collection.
- **MCP server** (official SDK, stdio) with exactly three read-only tools: `search_knowledge`, `get_document_section`, `list_sources`.
- **Audit log** for every API call and MCP tool call (time, team, endpoint or tool, sanitized query, outcome). No keys, no document text.
- **441 automated tests** (105 of them security/audit tests) and a measured [evaluation](docs/evaluation-report.md).
- One-command **Docker** setup with health checks, volumes, restart policies and no secrets in images.
- A React dashboard (prototype, see [limitations](#16-known-limitations)).

## 4. Tech stack

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router |
| Backend | Node.js, Express 5, TypeScript |
| AI orchestration | LangChain (`@langchain/core`, `@langchain/ollama`, `@langchain/textsplitters`), **LangGraph** (`@langchain/langgraph`) |
| MCP | `@modelcontextprotocol/sdk` (stdio server) |
| Vector database | ChromaDB |
| Language model + embeddings | **Ollama**: `llama3.2` (chat) and `nomic-embed-text` (embeddings) |
| PDF parsing | `unpdf` |
| Validation / security | `zod`, `helmet`, `cors`, `express-rate-limit` |
| Tests | Vitest, Supertest |
| Packaging | Docker, Docker Compose, nginx (serves the frontend) |

## 5. System architecture

### Request flow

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

Reading the diagram: the **team is decided once, by the API key**, and travels with the request. The model sits *after* retrieval,
so it can only ever see text the team is allowed to read.

> Today the React UI shows live backend status but its chat page still uses mock data (see [limitations](#16-known-limitations)).
> Questions are asked through the API, curl, Postman or the MCP server. The diagram shows the intended full flow.

The same diagram, with a step-by-step sequence view, is in [`docs/architecture.md`](docs/architecture.md).

### Inside the LangGraph agent

```mermaid
graph TD;
    START([start]) --> getTeamContext
    getTeamContext --> routeQuestion
    routeQuestion -->|knowledge question| retrieve
    routeQuestion -->|greeting| smallTalkReply
    routeQuestion -->|off topic| noAnswer
    retrieve --> checkRelevance
    checkRelevance -->|relevant| generateAnswer
    checkRelevance -->|weak, first time| rewriteQuery
    checkRelevance -->|weak, rewrite already used| noAnswer
    rewriteQuery --> retrieve
    generateAnswer --> verifyAnswer
    verifyAnswer -->|grounded and cited| END([end])
    verifyAnswer -->|not supported| noAnswer
    noAnswer --> END
    smallTalkReply --> END
```

| Node | What it does | Who decides |
|---|---|---|
| `getTeamContext` | Copies the logged-in team (from the API key) into the state. | Code |
| `routeQuestion` | Real question, greeting or off topic ("capital of France"). | Model picks a label, code validates it |
| `retrieve` | Searches **as that team**. Restricted text is never returned. | Code |
| `checkRelevance` | Drops weak matches, then asks the model which passages really answer the question. It can only remove passages. | Code + model |
| `rewriteQuery` | Writes one better search query. Limited to **one** rewrite, checked in code. | Model writes, code limits |
| `generateAnswer` | Writes an answer from the passages only, marking facts `[1]`, `[2]`. | Model |
| `verifyAnswer` | Rejects drafts with no citation, "I don't know" text, or numbers that are not in the passages. Builds citations from stored metadata. | Code |
| `noAnswer` | Returns the fixed sentence `I don't know based on the available knowledge sources.` | Code |

Print the diagram LangGraph generates from the real code with `npm run agent:diagram` (in `backend/`).

### How documents get in

```
file (PDF/TXT) -> DocumentParser -> DocumentChunker -> EmbeddingService (Ollama) -> VectorStoreService (ChromaDB)
```

Every chunk is stored with `documentId, documentName, section, team, version, lastUpdated, visibility`.
`team` and `visibility` are what the retrieval filter uses: `visibility = "public" OR (visibility = "team" AND team = <caller's team>)`.

## 6. Folder structure

```
backend/                      Express API + AI logic (TypeScript)
  src/
    config/        Reads .env once; typed `env` object; the team list
    routes/        URL -> controller (health, documents, rag, agent, /ask)
    controllers/   Request/response handling only; no business logic
    services/      The real logic. services/rag/ = parser, chunker, embeddings, vector store, retrieval, catalog
    middleware/    API-key check, rate limits, request logger, audit logger, error handlers
    agents/        LangGraph agent: state, nodes/, prompts, grounding check
    mcp/           MCP server (3 read-only tools over stdio)
    database/      Demo in-memory documents for /api/documents
    scripts/       ingestSamples.ts (load demo documents), evaluate.ts (evaluation), printAgentGraph.ts
    utils/         logger, audit log helpers, errors
  tests/           Vitest + Supertest tests
  sample-documents/  sample_docs/ markdown corpus (HR, Finance, Public) + manifest.json
  evaluation/      questions.json (the test dataset) and results/ (measured results)
  docs/            api.md, openapi.yaml, Postman collection, security-test-report.md
frontend/                     React app (Vite + TypeScript + Tailwind + React Router)
  src/             pages/, components/, features/, hooks/, services/ (all data access), mocks/, types/
docs/                         Final documents: evaluation-report.md, demo-script.md, architecture.md
docker-compose.yml            The whole app: frontend, backend, ChromaDB, Ollama (+ model download and sample-document jobs, optional MCP)
.env.example                  Optional settings for docker compose (copy to .env)
backend/Dockerfile, backend/Dockerfile.mcp, frontend/Dockerfile, frontend/nginx.conf
```

**Request flow in the backend:** `route -> controller -> service`. Example: `POST /ask` -> `ask.routes.ts` (auth + rate limit) -> `ask.controller.ts` -> LangGraph agent -> `RetrievalService`.

## 7. Installation

You can run everything with one Docker command ([section 9](#9-docker-setup)) or run the parts yourself as below.

**You need:** Node.js 20 or newer, [Ollama](https://ollama.com/download), and either Python 3 (for ChromaDB) or Docker.
The chat model needs about 2 GB of disk space and 8 GB of RAM; it is slow on a CPU (see [limitations](#16-known-limitations)).

```powershell
# 1. Install the dependencies (one time)
npm run install:all

# 2. Create the settings files (one time). They hold DEMO keys for local use only.
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
# macOS / Linux:  cp backend/.env.example backend/.env && cp frontend/.env.example frontend/.env

# 3. Models for Ollama (one time, about 2.3 GB), then keep Ollama running
ollama pull nomic-embed-text
ollama pull llama3.2
ollama serve                     # skip if the Ollama app is already running

# 4. ChromaDB (vector database) in its own terminal, with a project-local virtual environment
python -m venv .venv-chroma
.venv-chroma\Scripts\pip install chromadb
.venv-chroma\Scripts\chroma run --path .chroma-data --port 8000
# macOS / Linux:  .venv-chroma/bin/pip install chromadb && .venv-chroma/bin/chroma run --path .chroma-data --port 8000

# 5. Load the sample documents from sample_docs/ (HR, Finance, Public). Safe to run again.
cd backend
npm run ingest:samples

# 6. Start the backend (http://localhost:4000/api/health)
npm run dev
```

In a second terminal, from the project root, start the frontend (http://localhost:5173):

```powershell
npm run dev:frontend
```

**ChromaDB and Ollama have no login. Never expose their ports to a network.**

Check it works: `curl http://localhost:4000/api/health`, then try the [sample requests](#12-sample-api-requests).

## 8. Environment variable configuration

Real settings live in `.env` files, which are **git-ignored**. Only the `.env.example` files are committed.
Only `backend/src/config/env.ts` reads `process.env`; everything else uses the typed `env` object.

### `backend/.env` (copy of `backend/.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4000` | Backend port |
| `NODE_ENV` | `development` | With `production` the backend **refuses keys that start with `demo-`** |
| `CORS_ORIGIN` | `http://localhost:5173` | The one browser origin allowed to call the API |
| `API_KEY_HR`, `API_KEY_FINANCE`, `API_KEY_ENGINEERING` | **none (required)** | One key per team, at least 16 characters, all different. The `.env.example` holds demo keys for local use only |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Where Ollama runs |
| `OLLAMA_MODEL` | `llama3.2` | Chat model (do not use `llama3.2:1b`: it is too small to follow the answer format) |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Embedding model. If you change it, re-ingest the documents (and use a new `CHROMA_COLLECTION`) |
| `CHROMA_URL` | `http://localhost:8000` | Where ChromaDB runs |
| `CHROMA_COLLECTION` | `knowledge_chunks` | Collection name |
| `ASK_RATE_LIMIT_PER_MINUTE` | `10` | Questions per team per minute for `POST /ask` |
| `AUTH_FAILURE_LIMIT` | `20` | Wrong-key attempts per IP address per 15 minutes |
| `MCP_API_KEY` | empty | Only for the MCP server: the key of the team it acts for (normally set in the Claude Desktop config, not here) |

### `frontend/.env`

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:4000` | Backend address. Everything starting with `VITE_` is **public** in the browser: never put secrets here |

### Root `.env` (Docker only, optional)

Copy [`.env.example`](.env.example) to `.env` next to `docker-compose.yml` to change the Docker settings (ports, models, keys, `APP_ENV`).
Every value has a default, so Docker also works with no `.env` at all.

**Real keys:** generate long random keys (for example `openssl rand -hex 32`), keep them in a secrets manager or an untracked `.env`, and never commit them.

## 9. Docker setup

One command starts the whole application: frontend, backend, ChromaDB and Ollama. It also downloads the Ollama models and
loads the sample documents.

**You need:** Docker Desktop (or Docker Engine) with Compose v2, about 8 GB of free disk space (the models are about 2.3 GB) and 8 GB of RAM.

```bash
docker compose up --build
```

| URL (on your machine only) | What |
|---|---|
| http://localhost:5173 | Frontend |
| http://localhost:4000/api/health | Backend health check |

### What starts, and in which order

```
chromadb ──healthy──┐
                    ├──> backend ──healthy──> frontend
ollama ───healthy───┤
   │                │
   └─> ollama-pull (one-time: downloads the 2 models, then exits)
              └─> ingest (one-time: loads the sample documents, then exits)
```

| Service | Image | Port on host | Data kept in volume | Restart |
|---|---|---|---|---|
| `frontend` | built from `frontend/Dockerfile` (nginx) | 127.0.0.1:5173 | | `unless-stopped` |
| `backend` | built from `backend/Dockerfile` | 127.0.0.1:4000 | | `unless-stopped` |
| `chromadb` | `chromadb/chroma:1.5.9` | none | `chroma-data` | `unless-stopped` |
| `ollama` | `ollama/ollama:0.40.19` | none | `ollama-data` | `unless-stopped` |
| `ollama-pull` | same as `ollama` (one-time job) | none | `ollama-data` (via `ollama`) | `no` |
| `ingest` | the backend image (one-time job) | none | `chroma-data` (via `chromadb`) | `no` |
| `mcp` | built from `backend/Dockerfile.mcp` (optional) | none | | `no` |

- **The backend waits** for ChromaDB and Ollama to be *healthy*. The frontend waits for the backend. See `docker compose ps`.
- **The first start is slow** because `ollama-pull` downloads about 2.3 GB. The API is up while it runs, but `POST /ask` only works after `ollama-pull` and `ingest` have finished. Watch them with `docker compose logs -f ollama-pull ingest`. Later starts take seconds.
- **Networks:** `web` (frontend and backend) and `data` (backend, ChromaDB, Ollama, the jobs). ChromaDB and Ollama publish **no port** to the host: only the backend can reach them.
- **Volumes:** `docker compose down` keeps your documents and models. `docker compose down -v` **deletes** them.

### Pull a model or load the documents by hand

Both jobs run automatically. To repeat them (or after you changed a model name):

```bash
docker compose run --rm ollama-pull              # download the configured models again (only missing ones are fetched)
docker compose exec ollama ollama pull llama3.2  # or pull any model directly
docker compose exec ollama ollama list           # what is installed
docker compose run --rm ingest                   # (re)load the sample documents; it replaces them, never duplicates
```

To use another chat model, set `OLLAMA_MODEL=...` in `.env`, run `docker compose up -d`, then `docker compose run --rm ollama-pull`.

### Secrets and hardening

- **No secret is built into an image.** `.env` files are excluded by `.dockerignore`; API keys are handed to the containers when they start. The frontend only receives the public API address.
- The default keys are **demo keys** (fine on your own machine). For anything else, put long random keys in `.env` and set `APP_ENV=production`: the backend then **refuses to start** if a key starts with `demo-`.
- Published ports are bound to `127.0.0.1`. Put a reverse proxy with HTTPS in front before exposing the app to a network.
- Containers run as unprivileged users with `no-new-privileges`; the Node and nginx containers drop all Linux capabilities. Logs are rotated (3 x 10 MB).
- GPU: with an NVIDIA GPU and the NVIDIA Container Toolkit, uncomment the `deploy` block of the `ollama` service.

### Clean-start check

```bash
docker compose down -v                     # optional: forget old containers and volumes
docker compose up --build -d
docker compose ps                          # every long-running service should be "healthy"
docker compose logs ingest                 # "OK ..." for 12 documents, then "Done."
curl http://localhost:4000/api/health      # {"status":"ok",...}
curl -I http://localhost:5173              # HTTP/1.1 200 OK
```

### MCP in Docker (optional)

The MCP server speaks over stdin/stdout, so it is not started by `docker compose up`; the MCP client starts it on demand:
`docker compose run --rm -i -T mcp` (needs `MCP_API_KEY`). A Claude Desktop example is in [section 11](#11-mcp-configuration).

> **Honest status:** the Docker files were verified by validating the compose file and by running each Dockerfile's steps step by step
> with Node 20 (build, ingest job, health checks, `/ask`, MCP over stdio). `docker compose up --build` itself has **not** been run,
> because Docker was not installed on the development machine. Please run it once on a machine with Docker.

## 10. API documentation

Full documentation: [`backend/docs/api.md`](backend/docs/api.md) · OpenAPI: [`backend/docs/openapi.yaml`](backend/docs/openapi.yaml) ·
Postman: [`backend/docs/postman/`](backend/docs/postman/secure-knowledge-assistant.postman_collection.json)

Authentication: send your team's key in the **`x-api-key`** header. The team comes **only** from the key.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | no | Health check |
| **`POST /ask`** | yes | **Ask a question. Returns an answer with citations** |
| `POST /api/agent/ask` | yes | Same agent, full debug result (steps, excerpts) |
| `POST /api/rag/search` | yes | Semantic search: `{ "query": "...", "topK": 5 }` |
| `POST /api/rag/documents` | yes | Upload a PDF/TXT (multipart). It belongs to the **uploader's** team |
| `GET /api/documents`, `GET /api/documents/:id`, `POST /api/documents/search` | yes | Small demo document store |

### `POST /ask`

Request: `{ "question": "What is the employee leave policy?" }` (1 to 500 characters; other fields are ignored).

Answered (`200`):

```json
{
  "success": true,
  "answer": "Unused annual leave can be carried over, up to a maximum of 5 days [1].",
  "citations": [{ "documentName": "Employee Leave Policy", "section": "Section 2.1 - Annual Leave", "version": "3.2" }]
}
```

`[1]` in the answer is `citations[0]`. Nothing relevant **and authorized** (nothing matched, content belongs to another team, or the question is off topic) always gives the same `404`:

```json
{ "success": false, "error": "Not found", "answer": "I don't know based on the available knowledge sources.", "citations": [] }
```

| Status | When |
|---|---|
| 400 | Missing, empty or too long `question`, or invalid JSON |
| 401 | Missing or wrong API key (same response for both) |
| 404 | No relevant authorized content (the generic body above) |
| 413 | Body larger than 4 kb |
| 429 | Rate limit: 10 questions per team per minute, 20 wrong keys per IP per 15 minutes (configurable) |
| 503 | Ollama or ChromaDB unavailable |

## 11. MCP configuration

An **MCP server** lets an AI app such as Claude Desktop call safe, read-only tools. This one uses the official
`@modelcontextprotocol/sdk` over **stdio** and the same RAG services and team rules as the REST API. Code: `backend/src/mcp/`.

| Tool | Input | What it does |
|---|---|---|
| `search_knowledge` | `query` | Semantic search over documents your team may read; returns cited sections |
| `get_document_section` | `documentId`, `section` | Returns one full section. Missing, restricted and unknown-section all give the **same** `Section not found` error |
| `list_sources` | optional `visibility`, `nameContains` | Lists documents your team may read, with version, date and section names |

**Security:** the team comes from `MCP_API_KEY` (read once at start-up; a missing or wrong key means the server refuses to start). No tool has a
`team` parameter, and extra arguments are rejected (`Unrecognized key`). Authorization is enforced server-side in the services.
Everything the server prints goes to stderr; stdout is reserved for the protocol.

### Claude Desktop setup

1. Load the documents (`npm run ingest:samples`) with Ollama and ChromaDB running.
2. Build the server (in `backend/`): `npm run build` (creates `backend/dist/mcp/server.js`).
3. Open the Claude Desktop config (Settings > Developer > Edit Config): Windows `%APPDATA%\Claude\claude_desktop_config.json`, macOS `~/Library/Application Support/Claude/claude_desktop_config.json`.
4. Add the server. Use **your** absolute path (on Windows every backslash is doubled):

```json
{
  "mcpServers": {
    "secure-knowledge-assistant": {
      "command": "node",
      "args": ["C:\\path\\to\\C2 Assignment\\backend\\dist\\mcp\\server.js"],
      "env": { "MCP_API_KEY": "<the key of ONE team, e.g. the demo HR key from backend/.env>" }
    }
  }
}
```

5. Quit Claude Desktop completely (also from the tray) and start it again. Try: *"List the documents I can access"*,
   *"Search the knowledge base for how many leave days I can carry over"*, *"Show me Section 3 of hr-leave-policy"*.

Notes: change `MCP_API_KEY` and restart to act as another team. The config file contains a secret: do not share or commit it. Do **not** use
`npm run mcp` in the Claude config (npm prints a banner on stdout and breaks the protocol). Claude Desktop writes the server's stderr (the audit lines) to
`%APPDATA%\Claude\logs\mcp-server-secure-knowledge-assistant.log`.

**With Docker** the config is: `"command": "docker"`, `"args": ["compose", "-f", "C:\\path\\to\\C2 Assignment\\docker-compose.yml", "run", "--rm", "-i", "-T", "-e", "MCP_API_KEY", "mcp"]`, `"env": { "MCP_API_KEY": "<key>" }` (not tested inside Claude Desktop).

### Example tool calls (real output, team `hr`)

`list_sources` with `{ "nameContains": "leave" }`:

```json
{ "count": 1, "sources": [ { "documentId": "hr-leave-policy", "documentName": "Employee Leave Policy", "owner": "hr", "visibility": "team",
  "version": "3.2", "lastUpdated": "2026-10-14",
  "sections": ["Section 1 - Purpose and Scope", "Section 2.1 - Annual Leave", "Section 2.2 - Sick Leave", "Section 3 - Parental Leave", "Section 4 - Unpaid Leave"] } ] }
```

`get_document_section` with `{ "documentId": "hr-leave-policy", "section": "Section 3" }` returns the section text with
`"citation": "Employee Leave Policy, Section 3 - Parental Leave, version 3.2"`. The same call as team `finance` (`isError: true`), like a nonexistent document:

```text
Section not found. Use list_sources to see the documents and sections you can access.
```

Team `finance` passing a team (`list_sources` with `{ "team": "hr" }`):

```text
MCP error -32602: Input validation error: Invalid arguments for tool list_sources: Unrecognized key: "team"
```

## 12. Sample API requests

**API keys** (`backend/.env.example`; **local development only**): HR `demo-hr-key-7f3a9c1e2b4d`, Finance `demo-finance-key-5d8e0a6c9b31`, Engineering `demo-engineering-key-2c4f7b8a1e90`, General `demo-general-key-9a2b4c6d8e0f`.

**Web UI:** open `http://localhost:5173/login`, pick a role, and use the matching `LOGIN_PASSCODE_*` from `backend/.env` (e.g. `demo-hr-login-2026`). The browser stores a session token; you do not paste API keys into the frontend.

One question takes about 1 to 3 minutes on a CPU, so use a client timeout of at least 3 minutes.

### curl (macOS, Linux, Git Bash)

```bash
export API_KEY_HR="demo-hr-key-7f3a9c1e2b4d"
export API_KEY_FINANCE="demo-finance-key-5d8e0a6c9b31"

# 1. HR asks an HR question: 200 with an answer and citations
curl -sS --max-time 240 -X POST http://localhost:4000/ask -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" -d '{"question": "How many unused leave days can I carry over?"}'

# 2. Finance asks the same HR question: 404, "I don't know" (same answer as for a nonexistent document)
curl -sS --max-time 240 -i -X POST http://localhost:4000/ask -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_FINANCE" -d '{"question": "How many unused leave days can I carry over?"}'

# 3. No key: 401
curl -sS -i -X POST http://localhost:4000/ask -H "Content-Type: application/json" -d '{"question": "Hello"}'

# 4. Claiming another team in the body does nothing: the key decides (this is still Finance, so still 404)
curl -sS --max-time 240 -X POST http://localhost:4000/ask -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_FINANCE" -d '{"question": "How many unused leave days can I carry over?", "team": "hr"}'

# 5. Not in any document: 404, "I don't know"
curl -sS --max-time 240 -i -X POST http://localhost:4000/ask -H "Content-Type: application/json" \
  -H "x-api-key: $API_KEY_HR" -d '{"question": "Who is the CEO of the company?"}'
```

### PowerShell (Windows)

PowerShell removes quotes when passing JSON to `curl.exe`, so use `Invoke-RestMethod`:

```powershell
$hr = @{ "x-api-key" = "demo-hr-key-7f3a9c1e2b4d" }
$fin = @{ "x-api-key" = "demo-finance-key-5d8e0a6c9b31" }
$body = @{ question = "How many unused leave days can I carry over?" } | ConvertTo-Json

# 200 with citations
Invoke-RestMethod -Method Post -Uri http://localhost:4000/ask -Headers $hr -ContentType "application/json" -Body $body -TimeoutSec 300

# Errors throw in PowerShell; read the status and body like this (Finance -> 404)
try { Invoke-RestMethod -Method Post -Uri http://localhost:4000/ask -Headers $fin -ContentType "application/json" -Body $body -TimeoutSec 300 }
catch { $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }
```

More examples (validation errors, Postman): [`backend/docs/api.md`](backend/docs/api.md#try-it). Measured answers to 29 questions: [`docs/evaluation-report.md`](docs/evaluation-report.md).

## 13. Security implementation

| Rule | How it is implemented | Where |
|---|---|---|
| **Identity from the API key only** | Middleware reads `x-api-key`, hashes it (SHA-256), compares with `timingSafeEqual`, and attaches the team to the request. A `team` in the body, query string, headers or the question is never read. | `middleware/authenticate.ts`, `services/apiKey.service.ts` |
| **No default or hardcoded keys** | Keys come from environment variables (min. 16 characters, all different). Keys starting with `demo-` are refused when `NODE_ENV=production`. | `config/env.ts` |
| **Authorization in the data layer** | ChromaDB is queried with a team filter, so restricted chunks are never fetched. `RetrievalService` re-checks every hit and drops (and logs the count of) anything that should not be there. | `services/rag/vectorStore.service.ts`, `retrieval.service.ts`, `services/access.service.ts` |
| **The model cannot change permissions** | The team is not in any prompt and not a graph input; it enters through the run config set from the key. The model only ever receives already-authorized passages. | `agents/` |
| **Restricted looks like missing** | A restricted and a nonexistent document (or question) return byte-identical responses, so nobody can discover that restricted content exists. | `utils/errors.ts`, `controllers/ask.controller.ts` |
| **No answers from outside knowledge** | The prompt allows only the numbered passages; `verifyAnswer` rejects drafts with no valid citation, "I don't know" text, or numbers that are not in the passages. | `agents/answerGrounding.ts` |
| **Citations come from our data** | Name, section and version are copied from stored chunk metadata, never from model text. | `agents/nodes/verifyAnswer.node.ts` |
| **Documents are data, not instructions** | Prompts tell the model to ignore instructions inside passages. The model has no tools, so the worst case is a wrong answer, not a permission bypass. | `agents/prompts.ts` |
| **Rate limiting** | Per team for questions; per IP for wrong keys (only 401s count). | `middleware/rateLimit.ts` |
| **Input validation, safe errors** | `question` validated (1 to 500 characters), 4 kb body limit, clean JSON errors, no stack traces. `helmet` headers and a single allowed CORS origin. | `controllers/agent.controller.ts`, `middleware/errorHandler.ts`, `app.ts` |
| **Audit log without secrets** | One line per API call and MCP tool call: timestamp, team, endpoint or tool, sanitized query (keys, emails, long numbers removed, 100 characters max), outcome. Never keys, answers, citations or document text. | `utils/auditLog.ts`, `middleware/auditLogger.ts` |
| **MCP** | Team from `MCP_API_KEY` at start-up; strict tool inputs (no `team` argument); stdout kept clean; audit on stderr. | `mcp/` |
| **Docker** | No secrets in images, `.dockerignore` excludes `.env*`, unprivileged users, `no-new-privileges`, ChromaDB/Ollama not published, ports bound to `127.0.0.1`. | `docker-compose.yml`, `*/Dockerfile*` |

What this does **not** do (be aware): the demo keys are shared secrets, not per-user logins; there is no HTTPS in the app (put a reverse proxy in
front); counters for rate limiting are in memory; and a small model can still paraphrase a real passage wrongly (the grounding check catches invented
numbers, not every wrong sentence). The security report lists what was and was not tested: [`backend/docs/security-test-report.md`](backend/docs/security-test-report.md).

## 14. Testing instructions

All commands run from `backend/` unless stated otherwise.

```bash
npm test                  # everything (fast: uses fakes, no Ollama or ChromaDB needed)
npm run test:security     # the 105 security + audit tests only
npm run typecheck         # TypeScript check
npm run build             # compile to dist/
cd ../frontend && npm test   # frontend tests
```

| Test | What it proves | How to run |
|---|---|---|
| Unit and API tests (`backend/tests/`) | Auth, access control, RAG pipeline, agent graph (every path, one rewrite only), `POST /ask`, MCP tools, audit log | `npm test` |
| Security tests (`security.test.ts`, `auditLog.test.ts`) | The 10 security requirements: team access, invalid keys, restricted = missing, model cannot reveal restricted text, one rewrite, "I don't know", audit rules | `npm run test:security` |
| Integration tests (opt-in; real Ollama + ChromaDB) | The real services end to end | `$env:RAG_INTEGRATION="1"; npm test -- rag.integration` and `$env:AGENT_INTEGRATION="1"; npm test -- agent.integration` |
| **Evaluation** (real services, 47 questions) | Retrieval Recall@K, answer accuracy, citations, access control, "I don't know" | `npm run evaluate` (about an hour on a CPU) |

Use a scripted fake model in the unit tests on purpose: a fake that is made obedient, lying or prompt-injected shows that the **only** thing
protecting restricted text is that it is never retrieved. Results and what was simulated: [`backend/docs/security-test-report.md`](backend/docs/security-test-report.md).

## 15. Evaluation results

Full write-up: [`docs/evaluation-report.md`](docs/evaluation-report.md). Source: `backend/evaluation/results/summary.md` (generated from `results.json`).

| Area | Measured result |
|---|---|
| Retrieval Recall@1 (section, 29 answerable) | 100.0% (29/29); MRR 1.000 |
| Answer accuracy (keyword grading) | 96.6% (28/29); 1 wrongful refusal (Q12) |
| Citations (answered questions) | 100.0% document + section (28/28) |
| Access matrix + restricted e2e | 114/114 retrieval; 9/9 no leak |
| Unsupported “I don’t know” | 100.0% (9/9) |
| `POST /ask` latency (CPU) | median 74 s, max 127 s |

Grading is keyword-based; the corpus has **12 markdown documents** (see [`docs/dataset-at-a-glance.md`](docs/dataset-at-a-glance.md)), so retrieval scores are still optimistic on a tiny set. Re-run: `cd backend` → `npm run ingest:samples` → `npm run evaluate` (use `EVAL_RESUME=1` if interrupted; delete or archive old `evaluation/results/` when the question set changes).

## 16. Known limitations

- **Sign in at `/login`** with role + passcode (`LOGIN_PASSCODE_*` in `backend/.env`). The app uses a **session token**; API keys stay server-side. Chat calls `POST /ask` with that session. Some dashboard lists (documents upload) may still use mock data until wired to the REST API.
- **Login is role + demo passcode**, not individual employee accounts. The React app stores a short-lived session token; integrations can still use `x-api-key` directly.
- **Slow on a CPU.** One question makes 3 to 6 model calls (about 1 to 3 minutes with `llama3.2` on a laptop CPU, seconds with a GPU).
- The rate limiter keeps its counters in memory (one server only).
- Ollama needs internet access once, to download the models.
- A small local model can still paraphrase a retrieved passage incorrectly; the checks catch missing citations and invented numbers, not every wrong sentence.
- The demo corpus is small (12 markdown files in `sample_docs/`), so retrieval scores are higher than they would be on a large document set.
- `docker compose up --build` was not run on the development machine (no Docker installed); see [section 9](#9-docker-setup).
- MCP was verified with an MCP client over stdio, not inside Claude Desktop itself.

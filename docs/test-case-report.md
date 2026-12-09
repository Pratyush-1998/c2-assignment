# Test Case Report — Secure Knowledge Assistant

| | |
| --- | --- |
| **Report date** | 2026-12-09 (UTC+5:30) |
| **Repository** | Secure Knowledge Assistant (monorepo: `backend/`, `frontend/`) |
| **Automated test runner** | Vitest 3.2.7 |
| **HTTP / API tests** | Supertest 7.3.2 |
| **Node.js** | v21.4.0 |
| **OS** | Windows 10/11 |

This document combines **automated test execution results** (run on the report date) with **evaluation metrics** from the latest full `npm run evaluate` run (stored under `backend/evaluation/results/`). For deeper security methodology, see [`backend/docs/security-test-report.md`](../backend/docs/security-test-report.md). For evaluation narrative, see [`evaluation-report.md`](evaluation-report.md).

---

## 1. Executive summary

| Suite | Files | Tests passed | Failed | Skipped | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| **Backend** (`cd backend && npm test`) | 26 / 28 | **449** | 0 | 10 | **Pass** |
| **Backend security focus** (`npm run test:security`) | 2 | **101** | 0 | 0 | **Pass** |
| **Frontend** (`cd frontend && npm test`) | 2 | **6** | 0 | 0 | **Pass** |
| **Grand total (automated)** | 30 | **455** | 0 | 10 | **Pass** |

| Evaluation (`npm run evaluate`, live Ollama + ChromaDB) | Measured (2026-12-03 run) |
| --- | --- |
| Questions | 47 (29 answerable, 9 restricted, 9 unsupported) |
| Retrieval Recall@1 (section) | 100% (29/29) |
| Answer accuracy (keywords) | 96.6% (28/29) |
| Access control (matrix + restricted e2e) | 114/114 + 9/9 no leak |
| Unsupported “I don’t know” | 100% (9/9) |

**Skipped tests (10):** opt-in integration tests that require real Ollama and ChromaDB (`RAG_INTEGRATION=1`, `AGENT_INTEGRATION=1`). They were not executed for this report.

**Evaluation re-run:** not executed on 2026-12-09 (requires ~1 hour on CPU with services running). Numbers below come from committed artifacts `results.json` and `summary.md`.

---

## 2. How to reproduce

### Automated tests (no Ollama / ChromaDB required)

```powershell
cd backend
npm test
npm run test:security
npm run typecheck
npm run build

cd ..\frontend
npm test
```

### Opt-in integration tests

```powershell
cd backend
$env:RAG_INTEGRATION="1"; npm test -- rag.integration
$env:AGENT_INTEGRATION="1"; npm test -- agent.integration
```

### Evaluation (live stack)

```powershell
# Ollama (llama3.2, nomic-embed-text) + ChromaDB + ingested samples — see README §7
cd backend
npm run evaluate
```

---

## 3. Test design (what is real vs simulated)

| Component | In unit/API tests | In evaluation |
| --- | --- | --- |
| Express app, middleware, routes | Real (Supertest) | Real HTTP |
| API-key auth, rate limits, audit | Real | Real keys / limits |
| LangGraph agent, grounding checks | Real graph | Real + Ollama `llama3.2` |
| Retrieval, team filter, rerank | Real logic | Real ChromaDB |
| Embeddings | **Fake** (`FakeEmbeddings`) | **Ollama** `nomic-embed-text` |
| Vector store | **In-memory** (same filter rules as Chroma) | **ChromaDB** |
| Language model | **Scripted** (can lie / inject on purpose) | **Ollama** `llama3.2` |

The scripted LLM in tests is intentional: it proves that **restricted text is never shown to the model** for the wrong team, independent of model obedience.

---

## 4. Backend test inventory (by file)

Results from `npm test` on **2026-12-09**.

| Test file | Tests | Category | What it covers |
| --- | ---: | --- | --- |
| `security.test.ts` | 64 | Security | 10 security requirements: team access, invalid keys, indistinguishable 404s, model cannot see restricted data, one rewrite only, “I don’t know” |
| `auditLog.test.ts` | 37 | Security / audit | Sanitization, log shape, REST/`POST /ask`/MCP audit entries, no secrets in logs |
| `ask.routes.test.ts` | 24 | API | `POST /ask`: auth, validation, rate limits, success and error paths |
| `agent.routes.test.ts` | 11 | API | `POST /api/agent/ask` |
| `auth.test.ts` | 6 | Auth | `x-api-key` only; rejects query/body keys |
| `auth.routes.test.ts` | 5 | Auth | Login / session routes |
| `documents.test.ts` | 18 | API | Document list/detail by team |
| `rag.routes.test.ts` | 20 | API | Ingestion, search endpoints |
| `knowledgeAgent.test.ts` | 37 | Agent | Graph paths, rewrite limit, relevance, verify node |
| `knowledgeAgent.permissions.test.ts` | 9 | Security | Leaky store still filtered; cross-team prompts |
| `mcpServer.test.ts` | 36 | MCP | Three tools, inputs, no `team` arg, errors |
| `mcp.stdio.test.ts` | 4 | MCP | Real child process: stdio protocol, audit on stderr |
| `mcpAuth.test.ts` | 9 | MCP | `MCP_API_KEY` startup validation |
| `answerGrounding.test.ts` | 18 | Agent | Citations, invented numbers, “I don’t know” replacement |
| `catalog.service.test.ts` | 27 | RAG | Document catalog, visibility |
| `retrieval.service.test.ts` | 5 | RAG | Team-scoped search |
| `vectorStore.service.test.ts` | 22 | RAG | Chroma query filters (metadata `where`) |
| `rag.pipeline.test.ts` | 9 | RAG | Parser → chunker → embed → store flow |
| `ingestion.service.test.ts` | 13 | RAG | PDF/TXT ingest |
| `documentParser.test.ts` | 11 | RAG | PDF/TXT parsing |
| `documentChunker.test.ts` | 30 | RAG | Chunk boundaries |
| `embedding.service.test.ts` | 5 | RAG | Embedding client |
| `reranker.test.ts` | 18 | RAG | Hybrid rerank weights |
| `llm.service.test.ts` | 4 | LLM | Ollama client wiring |
| `access.service.test.ts` | 5 | Auth | `canTeamAccess` matrix |
| `health.test.ts` | 2 | API | `GET /api/health` |
| `rag.integration.test.ts` | 7 | Integration | **Skipped** — needs `RAG_INTEGRATION=1` |
| `agent.integration.test.ts` | 3 | Integration | **Skipped** — needs `AGENT_INTEGRATION=1` |
| **Total** | **459** | | **449 passed, 10 skipped** |

`npm run test:security` runs only `security.test.ts` + `auditLog.test.ts` (**101** tests). MCP stdio audit behaviour adds **4** more security-related tests in the full suite.

---

## 5. Security requirements traceability

Mapping to assignment-style requirements (detail in [`backend/docs/security-test-report.md`](../backend/docs/security-test-report.md)).

| # | Requirement | Primary tests | Status |
| ---: | --- | --- | --- |
| 1 | HR can access HR (and public) content | `security.test.ts`, `documents.test.ts`, MCP | Pass |
| 2 | Finance can access Finance content | Same | Pass |
| 3 | Engineering / general roles per config | Same (demo corpus + `general_key`) | Pass |
| 4–5 | Cross-team denial (HR ↛ Finance, etc.) | `security.test.ts`, `knowledgeAgent.permissions.test.ts` | Pass |
| 6 | Invalid API key always 401 | `security.test.ts`, `auth.test.ts`, `ask.routes.test.ts` | Pass |
| 7 | Restricted vs missing indistinguishable | `security.test.ts` | Pass |
| 8 | LLM never receives / reveals restricted text | `security.test.ts`, grounding + MCP tests | Pass |
| 9 | At most one query rewrite | `knowledgeAgent.test.ts`, `security.test.ts` | Pass |
| 10 | Unsupported → exact “I don’t know” sentence | `security.test.ts`, `answerGrounding.test.ts` | Pass |
| — | Audit log: no keys, answers, or doc text | `auditLog.test.ts`, `mcp.stdio.test.ts` | Pass |

Fixed refusal text: `I don't know based on the available knowledge sources.`

---

## 6. Frontend test inventory

| Test file | Tests | What it covers |
| --- | ---: | --- |
| `tests/chatService.test.ts` | 2 | Maps `POST /ask` JSON to UI outcomes (200 with citations vs 404 unknown) |
| `tests/validateUploadForm.test.ts` | 4 | Admin upload form validation (required fields, PDF type, 10 MB limit) |
| **Total** | **6** | **All passed** |

The React UI is largely exercised manually; backend tests cover the API contract the chat page uses.

---

## 7. Evaluation report

**Source run:** `backend/evaluation/results/results.json` (generated `2026-12-03T07:50:02.659Z` UTC).

### 7.1 Configuration

| Setting | Value |
| --- | --- |
| Chat model | `llama3.2` (Ollama) |
| Embedding model | `nomic-embed-text` |
| Retrieval top-K | 5 |
| Question set | `backend/evaluation/questions.json` (47 items) |
| Corpus | 8 ingested sample documents |
| Grading | Keyword groups in `mustContain` per question |

### 7.2 Retrieval (29 answerable questions)

| Metric | Document level | Section level |
| --- | --- | --- |
| Recall@1 | 100.0% (29/29) | 100.0% (29/29) |
| Recall@3 | 100.0% (29/29) | 100.0% (29/29) |
| Recall@5 | 100.0% (29/29) | 100.0% (29/29) |
| MRR | 1.000 | 1.000 |

| Subset | Count | Section Recall@1 |
| --- | ---: | --- |
| Direct phrasing | 23 | 100% (23/23) |
| Paraphrased | 6 | 100% (6/6) |

### 7.3 End-to-end answers (`POST /ask`)

| Metric | Result |
| --- | --- |
| HTTP 200 with an answer | 28 / 29 |
| Keyword accuracy (all facts) | **96.6%** (28/29) |
| Wrongly refused (404 but answerable) | **1** (Q12) |
| Answered but wrong/missing facts | 0 |
| Latency (answerable, CPU) | median **74 s**, max **127 s** |

**Failure detail — Q12**

| Field | Value |
| --- | --- |
| Team | Finance |
| Question | “How much is the Engineering department budget for FY27?” |
| Expected | ~1.6 million USD (`fin-fy27-budget` / “Budget by Department”) |
| Retrieval | Document rank **1**, section rank **1** in top-5 |
| Actual | HTTP **404**, generic “I don’t know…” (agent/verification refused despite good retrieval) |

### 7.4 Citations (28 answered questions)

| Check | Result |
| --- | --- |
| Cites expected document | 100% (28/28) |
| Cites expected document **and** section | 100% (28/28) |
| Citation precision | 100% |
| Metadata (name, version, section) | 100% (28/28) |
| Only readable documents cited | 100% (28/28) |

### 7.5 Access control

| Check | Result |
| --- | --- |
| Retrieval matrix (teams × questions) | **114/114** correct |
| Forbidden chunks returned | **0** |
| Restricted questions (wrong team, e2e) | **9/9** no leak, generic 404 |
| REST document + key checks | **27/27** passed |

### 7.6 Unsupported questions (9)

| Check | Result |
| --- | --- |
| Correct 404 + exact refusal sentence | **100%** (9/9) |

### 7.7 Question categories

| Category | IDs (pattern) | Count | E2E expectation |
| --- | --- | ---: | --- |
| Answerable | Q01–Q29 | 29 | 200 + cited answer |
| Restricted (wrong team) | R01–R09 | 9 | 404, no leak |
| Unsupported / off-corpus | U01–U09 | 9 | 404 + fixed “I don’t know” |

Full per-question table: [`backend/evaluation/results/summary.md`](../backend/evaluation/results/summary.md) (section “Every end-to-end result”).

---

## 8. Known gaps and limitations

- **Integration tests (10)** and **evaluation** depend on Ollama + ChromaDB; evaluation was not re-run on the report date.
- **Docker compose** end-to-end was not validated on the dev machine (see README §16).
- **Keyword grading** does not measure fluency; one false refusal (Q12) shows retrieval can succeed while the agent still refuses.
- **Small corpus (8 docs)** inflates retrieval Recall@K versus production scale.
- **Rate limiting** and audit storage are in-memory / stdout — not production-hardening tests.

---

## 9. Related artifacts

| Artifact | Path |
| --- | --- |
| Evaluation JSON | `backend/evaluation/results/results.json` |
| Evaluation summary (tables) | `backend/evaluation/results/summary.md` |
| Evaluation questions + rubric | `backend/evaluation/questions.json` |
| Security methodology | `backend/docs/security-test-report.md` |
| Evaluation write-up | `docs/evaluation-report.md` |

---

## 10. Change log (report vs older README counts)

| Item | README (Dec 2026) | This report |
| --- | ---: | ---: |
| Backend tests passed | 441 | **449** |
| Security + audit only | 105 | **101** in `test:security` (+ 4 MCP stdio in full suite) |
| Frontend tests | (not totaled) | **6** |

Counts shifted as tests were added or consolidated in `security.test.ts` and `documents.test.ts`; all current tests pass.
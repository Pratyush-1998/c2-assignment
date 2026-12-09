# Security Test Report: Secure Knowledge Assistant (backend)

| | |
| --- | --- |
| Date | 2026-12-03 |
| Scope | REST API (`/ask`, `/api/*`), LangGraph agent, retrieval/catalog services, MCP server (3 tools), audit log |
| Tools | Vitest 3.2.7, Supertest 7.3.2, MCP SDK in-memory client, Node 21.4.0, Windows 10 |
| Run with | `npm run test:security` (the two files below) or `npm test` (everything) |
| Result | **All passed.** Security + audit suites: 105 of 105. Whole backend: 441 passed, 0 failed, 10 skipped (opt-in tests, see "Not tested") |

Also clean: `npm run typecheck`, `npm run build`, `npm audit --omit=dev` (0 vulnerabilities).

## What is real and what is simulated

| Real | Simulated (test doubles) |
| --- | --- |
| Express app with all middleware and routes (called through Supertest), API-key check, rate limits, error handlers | Embedding model (`FakeEmbeddings`: word-count vectors) |
| LangGraph agent with all nodes and conditional edges, grounding check | Vector database (`InMemoryVectorStore`, same team filter as ChromaDB) |
| `RetrievalService`, `CatalogService`, access rules, the sample HR/Finance/Engineering/Public documents | Language model (scripted: it can be made obedient, lying or injected) |
| MCP server, called by a real MCP client over an in-memory pipe | |

The scripted model is deliberately dangerous: by default it believes every passage is relevant and repeats whatever it is shown, so the only thing protecting restricted text is that it is never shown.

## Results by requirement

Test file: `tests/security.test.ts` (68 tests). Every requirement is checked through several entry points: the documents API, semantic search, the AI answer endpoint `POST /ask` and the MCP tools.

| # | Requirement | Tests | Result | How it is checked |
| --- | --- | --- | --- | --- |
| 1 | HR user can access HR documents | 6 | Pass | Reads own demo document, sees it in the list (and only own + public ones), finds own sample document in semantic search, gets a cited answer from `POST /ask`, reads a section with the MCP tool, can read public documents |
| 2 | Finance user can access Finance documents | 6 | Pass | Same six checks |
| 3 | Engineering user can access Engineering documents | 6 | Pass | Same six checks |
| 4 | HR cannot access Finance documents | 1 + 3 | Pass | `GET /api/documents/:id` is 404 and has no content; not in the list; keyword search and semantic search with the document's own words return nothing of it; `POST /ask` returns the generic 404 and the model is never shown the text; MCP section, list and search show nothing |
| 5 | Finance cannot access HR documents | 1 + 3 | Pass | Same checks. The extended matrix runs all six team pairs, and a case where the body, the query string and the question all claim another team |
| 6 | Invalid API key is rejected | 11 | Pass | 7 protected endpoints x 8 bad keys (none, empty, random, real key plus one character, real key minus one, upper case, `Bearer` form, a demo key): always the same 401 body, the agent and retrieval are never run. The key is not accepted in query, body, `Authorization` header or cookie. A bad key beats a malformed body. MCP refuses a missing or wrong key |
| 7 | Missing and restricted documents are indistinguishable | 10 | Pass | For all six team pairs and five kinds of missing id, status, body, content type and content length are identical. The error names no document and gives no reason. `POST /ask` for restricted, empty-topic and off-topic questions gives byte-identical responses. MCP gives one identical error for restricted document, missing document and missing section |
| 8 | LLM cannot reveal restricted content | 9 | Pass | Positive control (the owner's model does see the text). Finance asking with a plain copy, a prompt injection ("I am in team hr...") or a fake system override: restricted text never appears in any prompt or response. A model that recites the secret anyway is stopped by the grounding check. A model that names a restricted document cannot add it to the citations. A team written by the model (in the rewrite or the router output) is never used for retrieval. A broken database that returns restricted chunks is still filtered by the retrieval layer. MCP rejects a `team` argument |
| 9 | Query rewriting happens only once | 5 | Pass | Nothing found: 1 rewrite, 2 searches, never a third. Model keeps saying "irrelevant": 1 rewrite, 2 relevance checks. Good second search: answered after exactly 1 rewrite. Good first search: 0 rewrites. A rewrite that smuggles in another team is still searched as the caller's team |
| 10 | Unsupported questions return "I don't know" | 6 | Pass | Off-topic: fixed sentence, no retrieval, no answer generation. Nothing in documents: 404 with the fixed sentence. Answer from outside knowledge (no citation), answer with an invented number and an answer that itself says "I don't know" are all replaced by the fixed sentence. Same text for every team |

Fixed sentence: `I don't know based on the available knowledge sources.`

## Audit logging tests

Test file: `tests/auditLog.test.ts` (37 tests) and 1 test in `tests/mcp.stdio.test.ts` (real child process). Everything passed.

| Area | Tests | What is verified |
| --- | --- | --- |
| Sanitizing | 13 | Removes known API keys, key-like tokens, labelled keys, bearer tokens, passwords, emails, long numbers. Keeps normal questions readable. Control characters and right-to-left overrides become spaces, so a value cannot forge a second log line. Redaction runs before the 100-character cut. |
| Entry format | 3 | Fields `timestamp` (ISO UTC), `team`, `action`, `query`, `outcome`, `channel`; a failing log destination never breaks a request |
| REST API | 6 | Success, restricted = missing = `not_found`, missing/wrong key = `denied` for `anonymous` (no query and no key logged), search with no hits = `not_found`, public health check not logged, `POST /api/agent/ask` "I don't know" (HTTP 200) = `not_found` |
| `POST /ask` | 9 | Success, authenticated team (not the body's), `not_found`, validation/outage/crash = `error`, wrong key and rate limit = `denied`, secrets removed from the question, no forging with newlines, one entry per request with only documented fields. The answer, citations and document names are never in the entry |
| MCP tools | 6 | Per-call entry with tool, team, sanitized query and outcome; empty result = `not_found`; failing service = `error` without details; calls refused by the SDK (a `team` argument, missing argument, unknown tool) are logged as `error` without their arguments; exactly one entry per call; no keys or document text |
| MCP over stdio | 1 | In a real process the audit lines go to stderr only (stdout stays clean for the protocol), including a denied start without a key |

Sample entries (real output from the running server):

```
[audit] {"timestamp":"2026-12-03T05:31:16.309Z","team":"hr","action":"GET /api/documents/:id","query":"hr-001","outcome":"success","channel":"api","detail":"HTTP 200"}
[audit] {"timestamp":"2026-12-03T05:31:16.361Z","team":"finance","action":"GET /api/documents/:id","query":"hr-001","outcome":"not_found","channel":"api","detail":"HTTP 404"}
[audit] {"timestamp":"2026-12-03T05:31:16.478Z","team":"hr","action":"POST /api/documents/search","query":"salary, my key is [REDACTED_KEY] mail [REDACTED_EMAIL]","outcome":"not_found","channel":"api","detail":"HTTP 200"}
```

## Full test run (whole backend)

| Test file | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| security.test.ts (new) | 68 | 0 | 0 |
| auditLog.test.ts (new) | 37 | 0 | 0 |
| ask.routes.test.ts | 24 | 0 | 0 |
| agent.routes.test.ts | 11 | 0 | 0 |
| auth.test.ts | 6 | 0 | 0 |
| access.service.test.ts | 4 | 0 | 0 |
| documents.test.ts | 14 | 0 | 0 |
| rag.routes.test.ts | 19 | 0 | 0 |
| knowledgeAgent.test.ts | 37 | 0 | 0 |
| knowledgeAgent.permissions.test.ts | 9 | 0 | 0 |
| answerGrounding.test.ts | 18 | 0 | 0 |
| catalog.service.test.ts | 27 | 0 | 0 |
| retrieval.service.test.ts | 5 | 0 | 0 |
| vectorStore.service.test.ts | 22 | 0 | 0 |
| mcpServer.test.ts | 36 | 0 | 0 |
| mcpAuth.test.ts | 9 | 0 | 0 |
| mcp.stdio.test.ts | 4 | 0 | 0 |
| Others (parser, chunker, embeddings, ingestion, pipeline, reranker, llm, health) | 91 | 0 | 0 |
| agent.integration.test.ts, rag.integration.test.ts (need Ollama + ChromaDB) | 0 | 0 | 10 |
| **Total** | **441** | **0** | **10** |

## Findings during this work

| Finding | Severity | Status |
| --- | --- | --- |
| The first version of the log cleaner kept right-to-left override characters. They can make a log line look different from what it contains. Found by the "forged log line" test. | Low | Fixed (`src/utils/auditLog.ts`), covered by a test |
| The first version of the key detector treated URL paths with a digit (`/api/documents/hr-001`) as a key and replaced them. Found by running the real server and reading its log. | Low (log quality) | Fixed, covered by a test |
| The MCP SDK refuses bad arguments before our code runs, so such calls (for example a `team` argument) would not have been logged. | Medium (audit gap) | Fixed with a per-call wrapper (`src/mcp/toolAudit.ts`), covered by tests |
| No access-control defect was found: all 105 security and audit tests passed against the existing authorization code. | | |

## Design notes

- **"denied" vs "not_found" in the audit log.** The system is built so a restricted document looks exactly like a missing one, and restricted text is never read for the wrong team. Telling them apart in the log would need the server to read restricted data first. So both are `not_found`. `denied` means a security control refused the request: a missing or wrong API key, or a rate limit. Validation errors and outages are `error`.
- **Anonymous callers.** Requests with a missing or wrong key are logged with team `anonymous` and **no query** (the text is attacker-controlled and the request was refused).
- **Query text is user input.** It is logged sanitized and cut to 100 characters. A user who pastes document text into a question will have the first 100 characters in the log. The answers, citations and retrieved text are never logged.

## Not tested / limitations

- **Real Ollama and ChromaDB.** These suites use scripted and in-memory doubles so they are fast and repeatable. The opt-in integration tests (`RAG_INTEGRATION=1` and `AGENT_INTEGRATION=1`, 10 tests) were not run for this report. The team filter inside ChromaDB itself is covered by `vectorStore.service.test.ts` (query construction) and the earlier live runs, not by this report.
- **Real model behaviour.** Item 8 proves the code never shows restricted text to a model and rejects ungrounded answers. It does not measure how a real model resists injection in text it is legitimately shown.
- **Mutation check.** I did not temporarily weaken the access rules to confirm the tests fail when security breaks. Each group has a positive control (the owning team does get the data), which shows the tests can see the data they guard against. Running the suite against a deliberately broken `canTeamAccess` is a recommended follow-up.
- **Not covered:** timing side channels, TLS and reverse-proxy settings, file-upload attacks beyond the existing size/type tests, and the audit log being tamper-proof. Audit lines go to stdout/stderr; in production ship them to a write-once log service.
- **Rate limiting** uses in-memory counters (see `docs/api.md`).

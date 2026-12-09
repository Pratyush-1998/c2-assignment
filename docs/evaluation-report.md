# Evaluation report: Secure Knowledge Assistant

Measured results from `npm run evaluate` against **47 hand-written questions** in
`backend/evaluation/questions.json` (29 answerable, 9 restricted, 9 unsupported), aligned with the
**12-document** corpus in `backend/sample-documents/sample_docs/` (see `docs/dataset-at-a-glance.md`).

> **Note:** The committed `backend/evaluation/results/` files may still reflect an **older** question set and corpus until you re-run `npm run ingest:samples` and `npm run evaluate`. Raw outputs: `results.json` and `summary.md`.

| Run metadata | Value |
|---|---|
| Date (UTC) | 2026-12-03T07:50:02.659Z |
| Chat model | llama3.2 (Ollama) |
| Embedding model | nomic-embed-text |
| Retrieval top-K | 5 |
| Node.js | v21.4.0 |

**How answers are graded:** keyword groups in `mustContain` (see `questions.json`). Expected answers were
written manually from `backend/sample-documents`. Spot-check individual answers before treating scores as
user-facing quality metrics.

**Corpus size:** 8 ingested documents — retrieval Recall@K on this set is optimistic compared with a large
knowledge base.

---

## Summary scores

| Area | Result |
|---|---|
| Retrieval Recall@1 / @5 (section, 29 answerable) | 100.0% (29/29) / 100.0% (29/29); MRR 1.000 |
| Paraphrased subset Recall@1 | 100.0% (6/6) |
| Answer accuracy (keyword facts) | 96.6% (28/29) |
| Wrongly refused (404 when answerable) | 1 (Q12) |
| Citation document + section (answered only) | 100.0% (28/28) |
| Citation metadata + readable-only | 100.0% (28/28) |
| Retrieval access matrix | 114/114 correct; 0 forbidden chunks |
| Restricted questions (wrong team, e2e) | 9/9 no leak; 9/9 generic 404 |
| Unsupported “I don’t know” | 100.0% (9/9) |
| REST document / key checks | 27/27 passed |
| Answer latency (answerable, CPU) | median 74 s, slowest 127 s |

---

## 1. Retrieval

| Metric | Document level | Section level |
|---|---|---|
| Recall@1 | 100.0% (29/29) | 100.0% (29/29) |
| Recall@3 | 100.0% (29/29) | 100.0% (29/29) |
| Recall@5 | 100.0% (29/29) | 100.0% (29/29) |
| MRR | 1.000 | 1.000 |

| Subset | Questions | Section Recall@1 | Section Recall@5 |
|---|---|---|---|
| direct | 23 | 100.0% (23/23) | 100.0% (23/23) |
| paraphrased | 6 | 100.0% (6/6) | 100.0% (6/6) |

Every answerable question had the expected document and section at rank 1 in the top 5.

---

## 2. End-to-end answers (POST /ask)

- Answered with status 200: **28/29**
- Answer accuracy (all expected keyword facts present): **96.6% (28/29)**
- Wrongly refused: **1** — **Q12** (Finance: “Engineering department budget for FY27”; retrieval ranked the section 1st but the agent returned 404)
- Answered but missing/wrong facts: **0**

**Notable wording:** Q28 answered correctly by keywords but begins with “According to passage [1], …” — awkward for users; worth a prompt tweak, not an access issue.

---

## 3. Citations (28 answered questions)

- Expected document: 100.0% (28/28)
- Expected document and section: 100.0% (28/28)
- Citation precision (cited sections are expected): 100.0%
- Name, version, section match ingested metadata: 100.0% (28/28)
- Only cites documents the team may read: 100.0% (28/28)

---

## 4. Access control

- Retrieval, all teams × all non-unsupported questions: **114/114** correct
  - Denied cases: **68/68**; restricted chunks returned: **0**
  - Allowed cases: **46/46** (expected document in top 5)
- End-to-end restricted (wrong team asks about another team’s doc): **9/9** without leak; **9/9** generic 404
- REST `GET /api/documents` + auth checks: **27/27** passed

---

## 5. Unsupported questions

- Correct refusal (404 + exact “I don't know based on the available knowledge sources.”): **100.0% (9/9)**

---

## Full per-question table

See `backend/evaluation/results/summary.md` (section “Every end-to-end result”) for all 47 rows.

---

## Reproducing

From `backend/` with Ollama (`llama3.2`, `nomic-embed-text`) and ChromaDB running and sample docs ingested:

```powershell
npm run evaluate
# Resume after interrupt:
$env:EVAL_RESUME="1"; npm run evaluate
# Regenerate summary.md only:
$env:EVAL_RESUME="1"; $env:EVAL_PARTS="summary"; npm run evaluate
```

---

## Docker

`docker compose up --build` was **not** run on the development machine (Docker not installed). Individual image build steps were simulated under `.docker-sim/` only.
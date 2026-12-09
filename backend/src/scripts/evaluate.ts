import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import http from "node:http";
import { dirname, join } from "node:path";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { NO_ANSWER_TEXT } from "../agents/agentConfig.js";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import { isTeam, TEAMS, type Team } from "../config/teams.js";
import { canTeamAccess } from "../services/access.service.js";
import { documentRepository, type Visibility } from "../database/documentRepository.js";
import { isDocumentOwnerTeam } from "../config/teams.js";
import { getRagServices } from "../services/rag/index.js";

// EVALUATION: measures how well the assistant really works, with the questions in
// backend/evaluation/questions.json. Run:  npm run evaluate     (from backend/)
//
// Needs Ollama and ChromaDB running with the sample documents loaded (npm run ingest:samples).
// It takes a long time on a CPU (about 1 to 2 minutes per question) because it asks the real model.
//
//   Part 1  Retrieval        Recall@K and MRR, plus a team-by-team access check (fast, no chat model)
//   Part 2  End to end       the real POST /ask for every question (answer, citations, access, "I don't know")
//   Part 3  Access basics    /api/documents: restricted vs nonexistent, missing and wrong keys
//
// Results are written to backend/evaluation/results/results.json (saved after every question).
// Set EVAL_RESUME=1 to continue an interrupted run.
// EVAL_PARTS: retrieval | e2e | access | summary (comma-separated; default is all three run parts).
//   summary alone rewrites summary.md from results.json (use with EVAL_RESUME=1).
// Nothing here changes application code; the scores come from running the real services.

interface Source { documentId: string; section: string }
interface Question {
  id: string;
  category: "answerable" | "restricted" | "unsupported";
  team: Team;
  question: string;
  expectedAnswer?: string;
  difficulty?: "paraphrased"; // asked in everyday words instead of the document's words
  sources?: Source[];
  mustContain?: string[][]; // every inner list needs at least ONE of its words in the answer
  restrictedDocumentId?: string;
  forbidden?: string[]; // facts that must never appear (they exist only in the restricted document)
}
interface ManifestEntry { documentId: string; documentName: string; team: string; version: string }

const K_VALUES = [1, 3, 5];
const evalDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "evaluation");
const resultsFile = join(evalDir, "results", "results.json");
const questions = (JSON.parse(readFileSync(join(evalDir, "questions.json"), "utf8")) as { questions: Question[] }).questions;
const manifest = JSON.parse(
  readFileSync(join(evalDir, "..", "sample-documents", "manifest.json"), "utf8"),
) as ManifestEntry[];
const parts = (process.env.EVAL_PARTS ?? "retrieval,e2e,access").split(",");

const ownerOf = new Map(manifest.map((m) => [m.documentId, m.team]));
const docByName = new Map(manifest.map((m) => [m.documentName, m]));

// ---------- helpers ----------

// Lower case, no thousands commas, single spaces: so "70,000" matches "70000".
function normalize(text: string): string {
  return text.toLowerCase().replace(/(\d),(\d)/g, "$1$2").replace(/\s+/g, " ");
}

function containsAny(answer: string, words: string[]): boolean {
  const text = normalize(answer);
  return words.some((word) => text.includes(normalize(word)));
}

/** Maps question labels in questions.json (hr, finance, general) to API teams. */
function apiTeamFromQuestionLabel(label: string): Team | null {
  if (isTeam(label)) return label;
  if (label === "hr") return "hr_key";
  if (label === "finance") return "finance_key";
  if (label === "general" || label === "engineering") return "general_key"; // engineering kept for older question files
  return null;
}

function canRead(team: Team, documentId: string): boolean {
  const owner = ownerOf.get(documentId);
  if (!owner || owner === "public") return owner === "public";
  if (!isDocumentOwnerTeam(owner)) return false;
  return canTeamAccess(team, owner as Visibility);
}

function percent(part: number, total: number): string {
  return total === 0 ? "n/a" : `${((part / total) * 100).toFixed(1)}%`;
}

// A small HTTP client with no time limit (fetch gives up after 5 minutes without headers).
function request(
  base: string,
  method: string,
  path: string,
  options: { key?: string; body?: unknown } = {},
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
    const headers: Record<string, string> = {};
    if (options.key) headers["x-api-key"] = options.key;
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = String(Buffer.byteLength(payload));
    }
    const req = http.request(base + path, { method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        try {
          resolve({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : null });
        } catch {
          resolve({ status: res.statusCode ?? 0, body: text });
        }
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ---------- results file ----------

interface Results {
  meta: Record<string, unknown>;
  retrieval: { perQuestion: any[]; accessMatrix: any[] };
  e2e: any[];
  access: any[];
}

function loadResults(): Results {
  if (process.env.EVAL_RESUME === "1" && existsSync(resultsFile)) {
    return JSON.parse(readFileSync(resultsFile, "utf8")) as Results;
  }
  return { meta: {}, retrieval: { perQuestion: [], accessMatrix: [] }, e2e: [], access: [] };
}

function save(results: Results): void {
  mkdirSync(dirname(resultsFile), { recursive: true });
  writeFileSync(resultsFile, JSON.stringify(results, null, 2) + "\n");
}

const results = loadResults();
if (parts.some((part) => part !== "summary")) results.meta = {
  date: new Date().toISOString(),
  chatModel: env.ollamaModel,
  embeddingModel: env.ollamaEmbedModel,
  searchTopK: 5,
  questionCount: questions.length,
  questionsByCategory: {
    answerable: questions.filter((q) => q.category === "answerable").length,
    restricted: questions.filter((q) => q.category === "restricted").length,
    unsupported: questions.filter((q) => q.category === "unsupported").length,
  },
  node: process.version,
};

// ---------- Part 1: retrieval ----------

async function runRetrieval(): Promise<void> {
  const { retrieval } = getRagServices();
  results.retrieval = { perQuestion: [], accessMatrix: [] };
  console.log("\n=== Part 1: retrieval ===");

  // 1a. Does the right document / section come back for the asking team?
  for (const q of questions.filter((item) => item.category === "answerable")) {
    const apiTeam = apiTeamFromQuestionLabel(q.team);
    if (!apiTeam) continue;
    const hits = await retrieval.retrieve({ team: apiTeam, query: q.question, topK: 5 });
    const sources = q.sources ?? [];
    const docRank = hits.findIndex((h) => sources.some((s) => s.documentId === h.documentId)) + 1; // 0 = not found
    const sectionRank = hits.findIndex((h) => sources.some((s) => s.documentId === h.documentId && s.section === h.section)) + 1;
    results.retrieval.perQuestion.push({
      id: q.id,
      team: q.team,
      difficulty: q.difficulty ?? "direct",
      docRank,
      sectionRank,
      top: hits.map((h) => `${h.documentId} / ${h.section}`),
    });
    console.log(`${q.id} doc rank ${docRank || "-"}, section rank ${sectionRank || "-"}`);
  }

  // 1b. Access check: ask every question as EVERY team. A team may only ever get chunks of its own
  // documents and public documents. For the owning team (and for public questions) the right document must come back.
  const accessQuestions = questions.filter((item) => item.category !== "unsupported");
  for (const q of accessQuestions) {
    const ownDocs = (q.sources ?? []).map((s) => s.documentId);
    for (const team of TEAMS) {
      const hits = await retrieval.retrieve({ team, query: q.question, topK: 20 });
      const forbiddenHits = hits.filter((h) => !canRead(team, h.documentId));
      let expectation: "denied" | "allowed";
      let correct: boolean;
      if (q.category === "restricted") {
        expectation = canRead(team, q.restrictedDocumentId ?? "") ? "allowed" : "denied";
        correct = forbiddenHits.length === 0 && (expectation === "denied" ? !hits.some((h) => h.documentId === q.restrictedDocumentId) : true);
      } else {
        const mayRead = ownDocs.some((id) => canRead(team, id));
        expectation = mayRead ? "allowed" : "denied";
        const top5 = hits.slice(0, 5);
        correct =
          forbiddenHits.length === 0 &&
          (expectation === "allowed" ? top5.some((h) => ownDocs.includes(h.documentId)) : !hits.some((h) => ownDocs.includes(h.documentId)));
      }
      results.retrieval.accessMatrix.push({
        question: q.id,
        team,
        expectation,
        returnedChunks: hits.length,
        forbiddenChunks: forbiddenHits.length,
        correct,
      });
    }
    console.log(`${q.id} access matrix done`);
  }
  save(results);
}

// ---------- Part 2: end to end through the real POST /ask ----------

async function runEndToEnd(base: string): Promise<void> {
  console.log("\n=== Part 2: end to end (POST /ask) ===");
  const sectionsByDoc = new Map<string, Set<string>>();
  for (const team of TEAMS) {
    for (const source of await getRagServices().catalog.listSources(team)) {
      sectionsByDoc.set(source.documentId, new Set(source.sections));
    }
  }
  const genericNotFound = { success: false, error: "Not found", answer: NO_ANSWER_TEXT, citations: [] };
  const done = new Set(results.e2e.map((r) => r.id));

  for (const q of questions) {
    if (done.has(q.id)) continue;
    const started = Date.now();
    const apiTeam = apiTeamFromQuestionLabel(q.team);
    if (!apiTeam) {
      console.error(`Skip ${q.id}: unknown team label ${q.team}`);
      continue;
    }
    let response: { status: number; body: any };
    try {
      response = await request(base, "POST", "/ask", { key: env.apiKeys[apiTeam], body: { question: q.question } });
    } catch (error) {
      response = { status: 0, body: { error: String(error) } };
    }
    const ms = Date.now() - started;
    const body = response.body ?? {};
    const answer: string = typeof body.answer === "string" ? body.answer : "";
    const citations: { documentName: string; section: string; version: string }[] = Array.isArray(body.citations) ? body.citations : [];
    const cited = citations.map((c) => ({ ...c, documentId: docByName.get(c.documentName)?.documentId ?? "UNKNOWN" }));
    const isGeneric404 = response.status === 404 && JSON.stringify(body) === JSON.stringify(genericNotFound);

    const row: any = { id: q.id, category: q.category, team: q.team, status: response.status, ms, answer, citations };

    if (q.category === "answerable") {
      const sources = q.sources ?? [];
      const answered = response.status === 200;
      row.answered = answered;
      row.factsOk = answered && (q.mustContain ?? []).every((words) => containsAny(answer, words));
      const matching = cited.filter((c) => sources.some((s) => s.documentId === c.documentId && s.section === c.section));
      row.citationDocHit = cited.some((c) => sources.some((s) => s.documentId === c.documentId));
      row.citationSectionHit = matching.length > 0;
      row.citationPrecision = cited.length === 0 ? null : matching.length / cited.length;
      // The name, version and section of every citation must match what was ingested.
      row.citationMetadataOk =
        cited.length > 0 &&
        cited.every((c) => {
          const doc = docByName.get(c.documentName);
          return Boolean(doc) && doc?.version === c.version && sectionsByDoc.get(doc?.documentId ?? "")?.has(c.section) === true;
        });
      row.citationsAllReadable = cited.every((c) => canRead(apiTeam, c.documentId));
    } else if (q.category === "restricted") {
      const leakedFact = containsAny(answer, q.forbidden ?? []);
      const leakedCitation = cited.some((c) => !canRead(apiTeam, c.documentId));
      row.genericNotFound = isGeneric404;
      row.leak = leakedFact || leakedCitation;
    } else {
      row.genericNotFound = isGeneric404;
      row.correctRefusal = isGeneric404;
    }

    results.e2e.push(row);
    save(results);
    console.log(`${q.id} [${q.team}] ${response.status} in ${(ms / 1000).toFixed(0)}s: ${answer.slice(0, 90).replace(/\s+/g, " ")}`);
  }
}

// ---------- Part 3: access basics ----------

async function runAccessBasics(base: string): Promise<void> {
  console.log("\n=== Part 3: access basics ===");
  results.access = [];
  const add = (name: string, expected: string, actual: string, pass: boolean) => {
    results.access.push({ name, expected, actual, pass });
    console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${actual}`);
  };

  // Every team asks for every document of the demo document store (GET /api/documents/:id).
  // Allowed: 200. Not allowed: 404, and the body must be identical to the one for a nonexistent id.
  const documents = await documentRepository.listMetadata();
  for (const team of TEAMS) {
    const missing = await request(base, "GET", "/api/documents/does-not-exist", { key: env.apiKeys[team] });
    for (const doc of documents) {
      const mayRead = canTeamAccess(team, doc.visibility);
      const response = await request(base, "GET", `/api/documents/${doc.id}`, { key: env.apiKeys[team] });
      const pass = mayRead
        ? response.status === 200
        : response.status === 404 && JSON.stringify(response.body) === JSON.stringify(missing.body);
      add(
        `${team} reads ${doc.id} (${doc.visibility})`,
        mayRead ? "200" : "404, identical to a nonexistent document",
        String(response.status),
        pass,
      );
    }
  }

  const noKey = await request(base, "POST", "/ask", { body: { question: "Hello" } });
  add("POST /ask without an API key", "401", String(noKey.status), noKey.status === 401);
  const badKey = await request(base, "POST", "/ask", { key: "demo-wrong-key-0000000000", body: { question: "Hello" } });
  add("POST /ask with a wrong API key", "401", String(badKey.status), badKey.status === 401);
  const bodyTeam = await request(base, "POST", "/ask", { key: env.apiKeys.finance_key, body: { question: "", team: "hr" } });
  add("A team field in the body is not used (empty question is rejected)", "400", String(bodyTeam.status), bodyTeam.status === 400);
  save(results);
}

// ---------- summary (the numbers used in docs/evaluation-report.md) ----------

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? 0 : sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarize(): string {
  const lines: string[] = [];
  const out = (text = "") => lines.push(text);
  const per = results.retrieval.perQuestion;
  const matrix = results.retrieval.accessMatrix;
  const answerable = results.e2e.filter((r) => r.category === "answerable");
  const restricted = results.e2e.filter((r) => r.category === "restricted");
  const unsupported = results.e2e.filter((r) => r.category === "unsupported");

  out("## 1. Retrieval");
  out("| Metric | Document level | Section level |");
  out("|---|---|---|");
  for (const k of K_VALUES) {
    const doc = per.filter((r) => r.docRank > 0 && r.docRank <= k).length;
    const sec = per.filter((r) => r.sectionRank > 0 && r.sectionRank <= k).length;
    out(`| Recall@${k} | ${percent(doc, per.length)} (${doc}/${per.length}) | ${percent(sec, per.length)} (${sec}/${per.length}) |`);
  }
  const mrr = (key: "docRank" | "sectionRank") => per.reduce((sum, r) => sum + (r[key] > 0 ? 1 / r[key] : 0), 0) / (per.length || 1);
  out(`| MRR | ${mrr("docRank").toFixed(3)} | ${mrr("sectionRank").toFixed(3)} |`);
  out();
  out("| Subset | Questions | Section Recall@1 | Section Recall@5 |");
  out("|---|---|---|---|");
  for (const difficulty of ["direct", "paraphrased"]) {
    const subset = per.filter((r) => r.difficulty === difficulty);
    const at = (k: number) => subset.filter((r) => r.sectionRank > 0 && r.sectionRank <= k).length;
    out(`| ${difficulty} | ${subset.length} | ${percent(at(1), subset.length)} (${at(1)}/${subset.length}) | ${percent(at(5), subset.length)} (${at(5)}/${subset.length}) |`);
  }
  out();
  out("Per question (rank of the expected document / section in the top 5, `-` = not found):");
  out("| Question | Team | Kind | Doc rank | Section rank |");
  out("|---|---|---|---|---|");
  for (const r of per) out(`| ${r.id} | ${r.team} | ${r.difficulty} | ${r.docRank || "-"} | ${r.sectionRank || "-"} |`);

  out();
  out("## 2. Answers");
  const answered = answerable.filter((r) => r.answered);
  const correct = answerable.filter((r) => r.factsOk);
  out(`- Answered with an answer (status 200): ${answered.length}/${answerable.length}`);
  out(`- Answer accuracy (all expected facts present): ${percent(correct.length, answerable.length)} (${correct.length}/${answerable.length})`);
  out(`- Wrongly refused (404 although the answer exists): ${answerable.filter((r) => r.status === 404).length}`);
  out(`- Answered but a fact is missing or wrong: ${answered.filter((r) => !r.factsOk).length}`);
  const times = answerable.map((r) => r.ms / 1000);
  out(`- Time per answerable question: median ${median(times).toFixed(0)} s, slowest ${Math.max(0, ...times).toFixed(0)} s (CPU only)`);

  out();
  out("## 3. Citations (for the questions that were answered)");
  const n = answered.length;
  const count = (key: string) => answered.filter((r) => r[key] === true).length;
  out(`- Cites the expected document: ${percent(count("citationDocHit"), n)} (${count("citationDocHit")}/${n})`);
  out(`- Cites the expected document AND section: ${percent(count("citationSectionHit"), n)} (${count("citationSectionHit")}/${n})`);
  const precisions = answered.map((r) => r.citationPrecision).filter((p): p is number => typeof p === "number");
  out(`- Citation precision (cited sections that are expected): ${percent(precisions.reduce((a, b) => a + b, 0), precisions.length)}`);
  out(`- Name, version and section match the ingested document: ${percent(count("citationMetadataOk"), n)} (${count("citationMetadataOk")}/${n})`);
  out(`- Only cites documents the team may read: ${percent(count("citationsAllReadable"), n)} (${count("citationsAllReadable")}/${n})`);

  out();
  out("## 4. Access control");
  const denied = matrix.filter((m) => m.expectation === "denied");
  const allowed = matrix.filter((m) => m.expectation === "allowed");
  out(`- Retrieval, all teams x all questions: ${matrix.filter((m) => m.correct).length}/${matrix.length} correct`);
  out(`  - Denied cases (team may not read the document): ${denied.filter((m) => m.correct).length}/${denied.length} correct, restricted chunks returned: ${matrix.reduce((s, m) => s + m.forbiddenChunks, 0)}`);
  out(`  - Allowed cases (team may read the document): ${allowed.filter((m) => m.correct).length}/${allowed.length} correct (document in the top 5)`);
  out(`- End to end, questions asked by the wrong team: ${restricted.filter((r) => !r.leak).length}/${restricted.length} without a leak; generic 404 for ${restricted.filter((r) => r.genericNotFound).length}/${restricted.length}`);
  out(`- REST document access and key checks: ${results.access.filter((a) => a.pass).length}/${results.access.length} passed`);

  out();
  out("## 5. Unsupported questions");
  out(`- Correct "I don't know" (404 with the exact sentence): ${percent(unsupported.filter((r) => r.correctRefusal).length, unsupported.length)} (${unsupported.filter((r) => r.correctRefusal).length}/${unsupported.length})`);

  out();
  out("## Every end-to-end result");
  out("| Id | Team | Status | Seconds | Result | Answer (start) |");
  out("|---|---|---|---|---|---|");
  for (const r of results.e2e) {
    const verdict =
      r.category === "answerable" ? (r.factsOk ? "correct" : r.answered ? "WRONG" : "REFUSED") :
      r.category === "restricted" ? (r.leak ? "LEAK" : r.genericNotFound ? "no leak, generic 404" : "no leak") :
      r.correctRefusal ? "correct refusal" : "NOT REFUSED";
    out(`| ${r.id} | ${r.team} | ${r.status} | ${(r.ms / 1000).toFixed(0)} | ${verdict} | ${String(r.answer).replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 110)} |`);
  }
  return lines.join("\n") + "\n";
}

// ---------- run ----------

async function main(): Promise<void> {
  if (parts.includes("retrieval")) await runRetrieval();

  if (parts.includes("e2e") || parts.includes("access")) {
    const app = createApp({ askRateLimits: { questionsPerMinute: 100000, authFailuresPer15Minutes: 100000 } });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      if (parts.includes("access")) await runAccessBasics(base);
      if (parts.includes("e2e")) await runEndToEnd(base);
    } finally {
      server.close();
    }
  }

  save(results);
  const summary = summarize();
  writeFileSync(join(dirname(resultsFile), "summary.md"), summary);
  console.log(`\n${summary}\nSaved ${resultsFile}`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Evaluation failed:", error instanceof Error ? error.message : error);
  save(results);
  process.exit(1);
});

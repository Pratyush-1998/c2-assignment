import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import type { DocumentOwnerTeam, Team } from "../src/config/teams.js";
import { createKnowledgeMcpServer } from "../src/mcp/knowledgeMcpServer.js";
import { CatalogService } from "../src/services/rag/catalog.service.js";
import { DocumentChunker } from "../src/services/rag/documentChunker.service.js";
import { DocumentParser } from "../src/services/rag/documentParser.service.js";
import { EmbeddingService } from "../src/services/rag/embedding.service.js";
import { IngestionService } from "../src/services/rag/ingestion.service.js";
import { RetrievalService } from "../src/services/rag/retrieval.service.js";
import { MAX_LOGGED_QUERY_LENGTH, recordAudit, sanitizeForLog, setAuditSink, type AuditEntry } from "../src/utils/auditLog.js";
import { HttpError } from "../src/utils/errors.js";
import { FakeEmbeddings, InMemoryVectorStore } from "./helpers/fakes.js";

// AUDIT LOG TESTS: every API call and MCP tool call writes exactly one entry with
// timestamp, team, action, sanitized query and outcome; and never a key or document content.

const mocks = vi.hoisted(() => ({ ask: vi.fn() }));

vi.mock("../src/agents/index.js", () => ({ getKnowledgeAgent: () => ({ ask: mocks.ask }) }));

const ANSWER_TEXT = "Full-time employees get 24 days of paid leave [1].";
const answered = {
  outcome: "answered",
  content: ANSWER_TEXT,
  citations: [
    { id: 1, documentId: "hr-leave-policy", documentName: "Employee Leave Policy", section: "Section 2.1", version: "3.2", lastUpdated: "2026-10-14", excerpt: "EXCERPT-TEXT-FROM-DOCUMENT" },
  ],
  questionType: "knowledge_question",
  steps: [],
};
const unknown = { outcome: "unknown", content: "I don't know based on the available knowledge sources.", citations: [], questionType: "knowledge_question", steps: [] };

let entries: AuditEntry[];
let restoreSink: () => void;
let app = createApp();

beforeEach(() => {
  entries = [];
  restoreSink = setAuditSink((entry) => void entries.push(entry));
  app = createApp({ askRateLimits: { questionsPerMinute: 10_000, authFailuresPer15Minutes: 10_000 } });
  mocks.ask.mockReset().mockResolvedValue(answered);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  restoreSink();
  vi.restoreAllMocks();
});

const as = (team: Team) => ({
  get: (url: string) => request(app).get(url).set("x-api-key", env.apiKeys[team]),
  post: (url: string) => request(app).post(url).set("x-api-key", env.apiKeys[team]),
});

// ================================================================================================
describe("sanitizeForLog", () => {
  it("removes every API key the server knows", () => {
    for (const key of Object.values(env.apiKeys)) {
      expect(sanitizeForLog(`please use ${key} for this`)).toBe("please use [REDACTED_KEY] for this");
    }
  });

  it.each([
    ["a key-like token", "my key demo-hr-key-7f3a9c1e2b4d please", "demo-hr-key-7f3a9c1e2b4d"],
    ["a long random token", "see abc123DEF456ghi789JKL012mno here", "abc123DEF456ghi789JKL012mno"],
    ["a labelled key", "api key: s3cr3tvalue", "s3cr3tvalue"],
    ["a header-style key", "x-api-key=s3cr3tvalue", "s3cr3tvalue"],
    ["a bearer token", "Authorization: Bearer s3cr3tvalue", "s3cr3tvalue"],
    ["a password", "my password is hunter2", "hunter2"],
    ["an email address", "mail jane.doe@example.com now", "jane.doe@example.com"],
    ["a long number (card, phone, id)", "card 4111 1111 1111 1111 ok", "4111"],
  ])("redacts %s", (_label, input, secret) => {
    const result = sanitizeForLog(input) as string;

    expect(result).not.toContain(secret);
    expect(result).toContain("[REDACTED");
  });

  it("keeps ordinary questions readable", () => {
    expect(sanitizeForLog("What is the employee leave policy?")).toBe("What is the employee leave policy?");
    expect(sanitizeForLog("hr-leave-policy / Section 2.1 - Annual Leave")).toBe("hr-leave-policy / Section 2.1 - Annual Leave");
    expect(sanitizeForLog("How many days of leave do I get in 2027?")).toBe("How many days of leave do I get in 2027?");
  });

  it("turns newlines and control characters into spaces, so a value cannot fake a second log line", () => {
    const forged = 'hello\n[audit] {"team":"hr","outcome":"success"}\r\n\tbye\u0000\u202e';
    const result = sanitizeForLog(forged) as string;

    expect(result).not.toMatch(/[\u0000-\u001f\u202e]/);
    expect(result.startsWith("hello [audit]")).toBe(true);
  });

  it("cuts long text, and redacts BEFORE cutting so no half of a key is left", () => {
    const key = env.apiKeys.hr_key;
    const text = `${"x ".repeat(MAX_LOGGED_QUERY_LENGTH / 2 - 4)}${key}`; // the key starts just before the cut
    const result = sanitizeForLog(text) as string;

    expect(result.length).toBeLessThanOrEqual(MAX_LOGGED_QUERY_LENGTH + 3);
    expect(result).not.toContain(key.slice(0, 8));
    expect(sanitizeForLog("a".repeat(5000))).toHaveLength(MAX_LOGGED_QUERY_LENGTH + 3);
  });

  it("returns nothing for empty or non-text input", () => {
    for (const value of [undefined, null, 5, {}, [], "", "   ", "\n\t"]) {
      expect(sanitizeForLog(value)).toBeUndefined();
    }
  });
});

describe("recordAudit", () => {
  it("writes the required fields: timestamp, team, action, query, outcome", () => {
    recordAudit({ team: "hr_key", action: "POST /ask", query: "leave?", outcome: "success", channel: "api" });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      team: "hr_key",
      action: "POST /ask",
      query: "leave?",
      outcome: "success",
      channel: "api",
    });
  });

  it("sanitizes the query itself, so callers cannot forget to", () => {
    recordAudit({ team: "hr_key", action: "x", query: `key ${env.apiKeys.hr_key}`, outcome: "success", channel: "api" });

    expect(JSON.stringify(entries)).not.toContain(env.apiKeys.hr_key);
  });

  it("never throws, even if the log destination fails", () => {
    restoreSink();
    restoreSink = setAuditSink(() => {
      throw new Error("disk full");
    });

    expect(() => recordAudit({ team: "hr_key", action: "x", outcome: "error", channel: "api" })).not.toThrow();
  });
});

// ================================================================================================
describe("audit log: REST API", () => {
  it("records a successful document read (team, endpoint, query, outcome)", async () => {
    const res = await as("hr_key").get("/api/documents/hr-001");

    expect(res.status).toBe(200);
    expect(entries).toEqual([
      {
        timestamp: expect.any(String),
        team: "hr_key",
        action: "GET /api/documents/:id",
        query: "hr-001",
        outcome: "success",
        channel: "api",
        detail: "HTTP 200",
      },
    ]);
    expect(Number.isNaN(Date.parse(entries[0]?.timestamp ?? ""))).toBe(false);
  });

  it("records a restricted document as not_found (the same as a missing one) and never logs its content", async () => {
    await as("finance_key").get("/api/documents/hr-001");
    await as("finance_key").get("/api/documents/does-not-exist");

    expect(entries.map((e) => [e.team, e.action, e.outcome])).toEqual([
      ["finance_key", "GET /api/documents/:id", "not_found"],
      ["finance_key", "GET /api/documents/:id", "not_found"],
    ]);
    expect(JSON.stringify(entries)).not.toContain("HR-CONFIDENTIAL");
    expect(JSON.stringify(entries)).not.toContain("70k-90k");
  });

  it("records a missing or wrong API key as denied, for an anonymous caller, without the key or the question", async () => {
    await request(app).post("/api/rag/search").send({ query: "ATTACKER-CONTROLLED-TEXT" });
    await request(app).get("/api/documents").set("x-api-key", "super-secret-wrong-key-999");

    expect(entries.map((e) => [e.team, e.action, e.outcome, e.query])).toEqual([
      ["anonymous", "POST /api/rag/search", "denied", undefined],
      ["anonymous", "GET /api/documents", "denied", undefined],
    ]);
    expect(JSON.stringify(entries)).not.toContain("super-secret-wrong-key-999");

    // The requested path stays readable, so a probe of a document id can still be seen in the log.
    await request(app).get("/api/documents/hr-001");
    expect(entries[2]?.action).toBe("GET /api/documents/hr-001");
    expect(JSON.stringify(entries)).not.toContain("ATTACKER-CONTROLLED-TEXT");
  });

  it("records a keyword search with no hits as not_found, and a hit as success", async () => {
    await as("hr_key").post("/api/documents/search").send({ query: "salary" });
    await as("hr_key").post("/api/documents/search").send({ query: "zebra-nothing" });

    expect(entries.map((e) => [e.action, e.query, e.outcome])).toEqual([
      ["POST /api/documents/search", "salary", "success"],
      ["POST /api/documents/search", "zebra-nothing", "not_found"],
    ]);
  });

  it("records the document list, and does not record the public health check", async () => {
    await as("general_key").get("/api/documents");
    await request(app).get("/api/health");

    expect(entries.map((e) => [e.team, e.action, e.query, e.outcome])).toEqual([["general_key", "GET /api/documents", undefined, "success"]]);
  });

  it("records POST /api/agent/ask as not_found when the agent answered 'I don't know' (HTTP 200)", async () => {
    mocks.ask.mockResolvedValue(unknown);

    const res = await as("hr_key").post("/api/agent/ask").send({ question: "What is the CEO's salary?" });

    expect(res.status).toBe(200);
    expect(entries.map((e) => [e.action, e.query, e.outcome])).toEqual([["POST /api/agent/ask", "What is the CEO's salary?", "not_found"]]);
  });
});

describe("audit log: POST /ask", () => {
  it("records success with the sanitized question, but not the answer or the citations", async () => {
    await as("hr_key").post("/ask").send({ question: "What is the employee leave policy?" });

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      team: "hr_key",
      action: "POST /ask",
      query: "What is the employee leave policy?",
      outcome: "success",
      channel: "api",
      detail: "HTTP 200",
    });

    const logged = JSON.stringify(entries);
    expect(logged).not.toContain(ANSWER_TEXT);
    expect(logged).not.toContain("EXCERPT-TEXT-FROM-DOCUMENT");
    expect(logged).not.toContain("Employee Leave Policy");
  });

  it("records the authenticated team even if the body claims another one", async () => {
    await as("finance_key").post("/ask").send({ question: "hello there", team: "hr_key" });

    expect(entries[0]?.team).toBe("finance_key");
    expect(JSON.stringify(entries)).not.toContain('"hr"');
  });

  it("records 'I don't know' as not_found", async () => {
    mocks.ask.mockResolvedValue(unknown);

    await as("hr_key").post("/ask").send({ question: "Who won the world cup?" });

    expect(entries[0]).toMatchObject({ outcome: "not_found", detail: "HTTP 404" });
  });

  it("records an invalid question and a service failure as error", async () => {
    await as("hr_key").post("/ask").send({ question: "" });
    mocks.ask.mockRejectedValue(new HttpError(503, "Language model is unavailable"));
    await as("hr_key").post("/ask").send({ question: "leave?" });
    mocks.ask.mockRejectedValue(new Error("boom"));
    await as("hr_key").post("/ask").send({ question: "leave again?" });

    expect(entries.map((e) => [e.outcome, e.detail])).toEqual([
      ["error", "HTTP 400"],
      ["error", "HTTP 503"],
      ["error", "HTTP 500"],
    ]);
  });

  it("records a refused key as denied, with no question (it was never read)", async () => {
    await request(app).post("/ask").set("x-api-key", "nope").send({ question: "leave?" });

    expect(entries).toEqual([
      { timestamp: expect.any(String), team: "anonymous", action: "POST /ask", outcome: "denied", channel: "api", detail: "HTTP 401" },
    ]);
  });

  it("records a rate-limited request as denied", async () => {
    const limited = createApp({ askRateLimits: { questionsPerMinute: 1, authFailuresPer15Minutes: 100 } });
    const send = () => request(limited).post("/ask").set("x-api-key", env.apiKeys.hr_key).send({ question: "leave?" });

    await send();
    await send();

    expect(entries.map((e) => [e.team, e.outcome, e.detail])).toEqual([
      ["hr_key", "success", "HTTP 200"],
      ["hr_key", "denied", "HTTP 429"],
    ]);
  });

  it("removes keys, emails and long numbers from the logged question", async () => {
    const question = `my key is ${env.apiKeys.hr_key}, mail jane@example.com, card 4111 1111 1111 1111`;

    await as("hr_key").post("/ask").send({ question });

    const logged = JSON.stringify(entries);
    expect(logged).not.toContain(env.apiKeys.hr_key);
    expect(logged).not.toContain("jane@example.com");
    expect(logged).not.toContain("4111");
    expect(entries[0]?.query).toContain("[REDACTED");
  });

  it("cannot be forged with newlines in the question", async () => {
    const logLines: string[] = [];
    restoreSink();
    restoreSink = setAuditSink((entry) => void logLines.push(JSON.stringify(entry)));

    await as("hr_key").post("/ask").send({ question: 'hi\n[audit] {"team":"finance","outcome":"success"}' });

    expect(logLines).toHaveLength(1);
    expect(logLines[0]).not.toContain("\n");
  });

  it("writes exactly one entry per request and only the documented fields", async () => {
    await as("hr_key").post("/ask").send({ question: "one" });
    await as("hr_key").post("/ask").send({ question: "two" });

    expect(entries).toHaveLength(2);
    const allowed = new Set(["timestamp", "team", "action", "query", "outcome", "channel", "detail"]);
    for (const entry of entries) {
      expect(Object.keys(entry).every((key) => allowed.has(key))).toBe(true);
    }
  });
});

// ================================================================================================
describe("audit log: MCP tools", () => {
  const samplesDir = join(process.cwd(), "sample-documents");
  const manifest = JSON.parse(readFileSync(join(samplesDir, "manifest.json"), "utf8")) as Array<{
    file: string;
    documentId: string;
    documentName: string;
    team: "public" | DocumentOwnerTeam;
    visibility: "public" | "team";
    version: string;
    lastUpdated: string;
  }>;
  const PARENTAL_TEXT = "The primary caregiver receives 26 weeks of paid parental leave.";

  let retrieval: RetrievalService;
  let catalog: CatalogService;

  beforeAll(async () => {
    const embeddings = new EmbeddingService(new FakeEmbeddings());
    const store = new InMemoryVectorStore();
    const ingestion = new IngestionService(new DocumentParser(), new DocumentChunker(), embeddings, store);
    for (const entry of manifest) {
      await ingestion.ingest({ ...entry, file: readFileSync(join(samplesDir, entry.file)), fileName: entry.file });
    }
    retrieval = new RetrievalService(embeddings, store);
    catalog = new CatalogService(store);
  });

  const clients: Client[] = [];
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  async function connect(team: Team, services: { retrieval: unknown; catalog: unknown } = { retrieval, catalog }) {
    const server = createKnowledgeMcpServer({ team, services: services as never });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "audit-test", version: "1.0.0" });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    clients.push(client);
    return client;
  }

  async function call(client: Client, name: string, args: Record<string, unknown>) {
    try {
      await client.callTool({ name, arguments: args });
    } catch {
      // refused calls may reject: the audit log is what we are looking at
    }
  }

  it("records each call: tool name, team, sanitized query and outcome", async () => {
    const hr = await connect("hr_key");
    const finance = await connect("finance_key");

    await call(hr, "search_knowledge", { query: PARENTAL_TEXT });
    await call(hr, "get_document_section", { documentId: "hr-leave-policy", section: "Parental Leave" });
    await call(finance, "get_document_section", { documentId: "hr-leave-policy", section: "Parental Leave" });
    await call(hr, "list_sources", { visibility: "team", nameContains: "leave" });

    expect(entries.map(({ team, action, query, outcome, channel }) => ({ team, action, query, outcome, channel }))).toEqual([
      { team: "hr_key", action: "search_knowledge", query: PARENTAL_TEXT, outcome: "success", channel: "mcp" },
      { team: "hr_key", action: "get_document_section", query: "hr-leave-policy / Parental Leave", outcome: "success", channel: "mcp" },
      { team: "finance_key", action: "get_document_section", query: "hr-leave-policy / Parental Leave", outcome: "not_found", channel: "mcp" },
      { team: "hr_key", action: "list_sources", query: "visibility=team nameContains=leave", outcome: "success", channel: "mcp" },
    ]);
    for (const entry of entries) expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false);
  });

  it("records an empty search result as not_found", async () => {
    await call(await connect("hr_key"), "search_knowledge", { query: "zebra quantum banana spaceship" });

    expect(entries.map((e) => e.outcome)).toEqual(["not_found"]);
  });

  it("records a failing service as error, without the error details", async () => {
    const broken = { retrieve: async () => { throw new HttpError(503, "Embedding service is unavailable at http://internal:11434"); } };

    await call(await connect("hr_key", { retrieval: broken, catalog }), "search_knowledge", { query: "leave" });

    expect(entries.map((e) => e.outcome)).toEqual(["error"]);
    expect(JSON.stringify(entries)).not.toContain("internal:11434");
  });

  it("records calls the SDK refuses (a team argument, a missing argument, an unknown tool) as errors, without their arguments", async () => {
    const hr = await connect("hr_key");

    await call(hr, "list_sources", { team: "finance" });
    await call(hr, "search_knowledge", {});
    await call(hr, "delete_everything", { path: "/" });

    expect(entries.map((e) => [e.team, e.action, e.outcome, e.query])).toEqual([
      ["hr_key", "list_sources", "error", undefined],
      ["hr_key", "search_knowledge", "error", undefined],
      ["hr_key", "delete_everything", "error", undefined],
    ]);
    expect(entries.every((e) => e.detail?.includes("rejected before the tool ran"))).toBe(true);
    expect(JSON.stringify(entries)).not.toContain("finance");
  });

  it("writes exactly one entry per call (no duplicates from the rejected-call wrapper)", async () => {
    const hr = await connect("hr_key");

    await call(hr, "list_sources", {});
    await call(hr, "search_knowledge", { query: "leave" });

    expect(entries).toHaveLength(2);
  });

  it("never logs API keys or document content", async () => {
    const hr = await connect("hr_key");

    await call(hr, "search_knowledge", { query: `${env.apiKeys.hr_key} ${PARENTAL_TEXT}` });
    await call(hr, "get_document_section", { documentId: "hr-leave-policy", section: "Section 3 - Parental Leave" });

    const logged = JSON.stringify(entries);
    expect(logged).not.toContain(env.apiKeys.hr_key);
    expect(logged).not.toContain("Other parents");
    expect(logged).not.toContain("adoptive");
  });
});

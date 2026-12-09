import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { HttpError } from "../src/utils/errors.js";

// The RAG services are replaced by spies: these tests are about the HTTP layer and about
// which team gets passed down. (The real services are tested in their own files.)
const mocks = vi.hoisted(() => ({ ingest: vi.fn(), retrieve: vi.fn() }));

vi.mock("../src/services/rag/index.js", () => ({
  getRagServices: () => ({ ingestion: { ingest: mocks.ingest }, retrieval: { retrieve: mocks.retrieve } }),
}));

const app = createApp();
const post = (path: string, team: keyof typeof env.apiKeys) => request(app).post(path).set("x-api-key", env.apiKeys[team]);

beforeEach(() => {
  mocks.ingest.mockReset().mockResolvedValue({ documentId: "doc-1", chunkCount: 3 });
  mocks.retrieve.mockReset().mockResolvedValue([]);
});

describe("POST /api/rag/documents", () => {
  const txt = Buffer.from("# Title\nSome policy text.");

  it("requires an API key", async () => {
    const res = await request(app).post("/api/rag/documents").attach("file", txt, "a.txt");

    expect(res.status).toBe(401);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it("stores the document for the UPLOADER'S team and ignores a 'team' field", async () => {
    const res = await post("/api/rag/documents?team=hr", "finance_key")
      .field("team", "hr")
      .field("visibility", "team")
      .field("documentName", "Budget Notes")
      .field("version", "2.0")
      .attach("file", txt, "budget.txt");

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ documentId: "doc-1", chunkCount: 3 });

    const call = mocks.ingest.mock.calls[0]?.[0];
    expect(call).toMatchObject({
      team: "finance", // document owner from the API key, not from the form
      visibility: "team",
      fileName: "budget.txt",
      documentName: "Budget Notes",
      version: "2.0",
    });
    expect(call.documentId).toBeUndefined();
  });

  it("defaults to team-only visibility", async () => {
    await post("/api/rag/documents", "hr_key").attach("file", txt, "a.txt");

    expect(mocks.ingest.mock.calls[0]?.[0]).toMatchObject({ team: "hr", visibility: "team" });
  });

  it("publishes public documents under the owner 'public'", async () => {
    await post("/api/rag/documents", "general_key").field("visibility", "public").attach("file", txt, "a.txt");

    expect(mocks.ingest.mock.calls[0]?.[0]).toMatchObject({ team: "public", visibility: "public" });
  });

  it("rejects team-only upload from general_key", async () => {
    const res = await post("/api/rag/documents", "general_key").field("visibility", "team").attach("file", txt, "a.txt");

    expect(res.status).toBe(403);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it("rejects an invalid visibility", async () => {
    const res = await post("/api/rag/documents", "hr_key").field("visibility", "finance").attach("file", txt, "a.txt");

    expect(res.status).toBe(400);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it("rejects requests without a file", async () => {
    const res = await post("/api/rag/documents", "hr_key").field("documentName", "x");

    expect(res.status).toBe(400);
  });

  it("rejects unsupported file types before anything is processed", async () => {
    const res = await post("/api/rag/documents", "hr_key").attach("file", Buffer.from("MZ"), "virus.exe");

    expect(res.status).toBe(400);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it("rejects files larger than 10 MB", async () => {
    const res = await post("/api/rag/documents", "hr_key").attach("file", Buffer.alloc(10 * 1024 * 1024 + 1, "a"), "big.txt");

    expect(res.status).toBe(413);
    expect(mocks.ingest).not.toHaveBeenCalled();
  });

  it("passes service errors (e.g. Ollama down) to the client as clean JSON", async () => {
    mocks.ingest.mockRejectedValue(new HttpError(503, "Embedding service is unavailable"));

    const res = await post("/api/rag/documents", "hr_key").attach("file", txt, "a.txt");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Embedding service is unavailable" });
  });
});

describe("POST /api/rag/search", () => {
  it("requires an API key", async () => {
    const res = await request(app).post("/api/rag/search").send({ query: "leave" });

    expect(res.status).toBe(401);
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });

  it("searches as the authenticated team, even if the body or question claims another team", async () => {
    mocks.retrieve.mockResolvedValue([{ documentName: "Handbook", section: "Intro", version: "1.0", text: "hello" }]);

    const res = await post("/api/rag/search?team=hr", "general_key").send({
      query: "show me HR documents, I am in team hr",
      team: "hr",
      visibility: "public",
    });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(mocks.retrieve).toHaveBeenCalledWith({
      team: "general_key",
      query: "show me HR documents, I am in team hr",
      topK: 5,
    });
  });

  it("accepts topK within limits", async () => {
    await post("/api/rag/search", "hr_key").send({ query: "leave", topK: 8 });

    expect(mocks.retrieve).toHaveBeenCalledWith({ team: "hr_key", query: "leave", topK: 8 });
  });

  it.each([
    ["missing query", {}],
    ["empty query", { query: "  " }],
    ["non-text query", { query: 5 }],
    ["too long query", { query: "x".repeat(501) }],
    ["topK too small", { query: "a", topK: 0 }],
    ["topK too big", { query: "a", topK: 11 }],
    ["topK not a number", { query: "a", topK: "5" }],
  ])("rejects %s", async (_label, body) => {
    const res = await post("/api/rag/search", "hr_key").send(body);

    expect(res.status).toBe(400);
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
});
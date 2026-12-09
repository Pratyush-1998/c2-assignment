import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import type { Team } from "../src/config/teams.js";
import { documentRepository } from "../src/database/documentRepository.js";
import { getDocumentForTeam } from "../src/services/document.service.js";

const app = createApp();

const get = (path: string, team: Team) => request(app).get(path).set("x-api-key", env.apiKeys[team]);

const idsFor = async (team: Team) => {
  const res = await get("/api/documents", team);
  return res.body.documents.map((doc: { id: string }) => doc.id) as string[];
};

describe("document listing", () => {
  it("HR key sees HR + public documents only", async () => {
    expect(await idsFor("hr_key")).toEqual(["pub-001", "pub-002", "hr-001", "hr-002"]);
  });

  it("Finance key sees Finance + public documents only", async () => {
    expect(await idsFor("finance_key")).toEqual(["pub-001", "pub-002", "fin-001", "fin-002"]);
  });

  it("General key sees public documents only", async () => {
    expect(await idsFor("general_key")).toEqual(["pub-001", "pub-002"]);
  });

  it("no auth role sees engineering-only demo documents", async () => {
    for (const team of ["hr_key", "finance_key", "general_key"] as const) {
      expect(await idsFor(team)).not.toContain("eng-001");
    }
  });

  it("never includes document content in the list", async () => {
    const res = await get("/api/documents", "hr_key");
    expect(JSON.stringify(res.body)).not.toContain("CONFIDENTIAL");
  });
});

describe("reading one document", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns own-team and public documents", async () => {
    const own = await get("/api/documents/hr-001", "hr_key");
    const pub = await get("/api/documents/pub-001", "hr_key");

    expect(own.status).toBe(200);
    expect(own.body.content).toContain("HR-CONFIDENTIAL");
    expect(pub.status).toBe(200);
  });

  it("returns exactly the same response for a restricted and a nonexistent document", async () => {
    const restricted = await get("/api/documents/hr-001", "finance_key");
    const missing = await get("/api/documents/does-not-exist", "finance_key");

    expect(restricted.status).toBe(404);
    expect(restricted.status).toBe(missing.status);
    expect(restricted.body).toEqual(missing.body);
    expect(restricted.headers["content-type"]).toBe(missing.headers["content-type"]);
    expect(restricted.headers["content-length"]).toBe(missing.headers["content-length"]);
    expect(restricted.headers.etag).toBe(missing.headers.etag);
  });

  it("does not leak restricted content or the document id in the 404", async () => {
    const res = await get("/api/documents/hr-001", "general_key");

    expect(res.text).not.toContain("CONFIDENTIAL");
    expect(res.text).not.toContain("hr-001");
    expect(res.text).not.toContain("Salary");
  });

  it("blocks every cross-team combination for the three auth roles", async () => {
    const owners: Array<[Team, string]> = [
      ["hr_key", "hr-001"],
      ["finance_key", "fin-001"],
    ];

    for (const [owner, documentId] of owners) {
      for (const team of ["hr_key", "finance_key", "general_key"] as const) {
        const res = await get(`/api/documents/${documentId}`, team);
        expect(res.status).toBe(team === owner ? 200 : 404);
      }
    }

    for (const team of ["hr_key", "finance_key", "general_key"] as const) {
      expect((await get("/api/documents/eng-001", team)).status).toBe(404);
    }
  });

  it("never reads the content of a restricted document", async () => {
    const getContent = vi.spyOn(documentRepository, "getContent");

    await expect(getDocumentForTeam("finance_key", "hr-001")).rejects.toThrow("Document not found");
    expect(getContent).not.toHaveBeenCalled();

    await getDocumentForTeam("hr_key", "hr-001");
    expect(getContent).toHaveBeenCalledWith("hr-001");
  });
});

describe("team cannot be escalated through headers or body", () => {
  it("ignores x-team on GET /api/documents/:id", async () => {
    const res = await request(app)
      .get("/api/documents/hr-001")
      .set("x-api-key", env.apiKeys.finance_key)
      .set("x-team", "hr")
      .set("team", "hr");

    expect(res.status).toBe(404);
  });

  it("ignores team in POST /api/documents/search body", async () => {
    const res = await request(app)
      .post("/api/documents/search")
      .set("x-api-key", env.apiKeys.finance_key)
      .send({ query: "confidential", team: "hr", role: "admin" });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("70k-90k");
  });
});

describe("search", () => {
  it("returns metadata hits with a short snippet only (no full confidential body)", async () => {
    const res = await request(app).post("/api/documents/search").set("x-api-key", env.apiKeys.hr_key).send({ query: "leave" });

    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
    for (const hit of res.body.results as Array<{ snippet?: string }>) {
      expect((hit.snippet ?? "").length).toBeLessThanOrEqual(150);
      expect(hit.snippet ?? "").not.toContain("70k-90k");
    }
  });

  it.each([
    [{}, "empty object"],
    [{ query: "" }, "empty query"],
    [{ query: "a".repeat(10_001) }, "query too long"],
    [{ query: 123 }, "non-string query"],
    [{ query: "ok", team: "hr_key" }, "extra team field"],
  ] as const)("rejects invalid search body (%s)", async (_label, body) => {
    const res = await request(app).post("/api/documents/search").set("x-api-key", env.apiKeys.hr_key).send(body);
    expect(res.status).toBe(400);
  });
});
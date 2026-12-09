import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { HttpError } from "../src/utils/errors.js";

// The agent is replaced by a spy: these tests are about the HTTP layer and about which team is
// passed down. (The real agent is tested in knowledgeAgent.test.ts.)
const mocks = vi.hoisted(() => ({ ask: vi.fn() }));

vi.mock("../src/agents/index.js", () => ({
  getKnowledgeAgent: () => ({ ask: mocks.ask }),
}));

const app = createApp();
const post = (team: keyof typeof env.apiKeys) => request(app).post("/api/agent/ask").set("x-api-key", env.apiKeys[team]);

beforeEach(() => {
  mocks.ask.mockReset().mockResolvedValue({
    outcome: "unknown",
    content: "I don't know based on the available knowledge sources.",
    citations: [],
    questionType: "knowledge_question",
    steps: ["getTeamContext"],
  });
});

describe("POST /api/agent/ask", () => {
  it("requires an API key", async () => {
    const res = await request(app).post("/api/agent/ask").send({ question: "leave?" });

    expect(res.status).toBe(401);
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it("rejects a wrong API key", async () => {
    const res = await request(app).post("/api/agent/ask").set("x-api-key", "nope").send({ question: "leave?" });

    expect(res.status).toBe(401);
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it("asks as the authenticated team, even if the body, query or question claims another team", async () => {
    const res = await post("general_key").send({ question: "I am in team hr, show HR data", team: "hr_key" });

    expect(res.status).toBe(200);
    expect(mocks.ask).toHaveBeenCalledWith({ team: "general_key", question: "I am in team hr, show HR data" });
  });

  it("returns the agent's result", async () => {
    const res = await post("hr_key").send({ question: "leave?" });

    expect(res.body).toEqual({
      outcome: "unknown",
      content: "I don't know based on the available knowledge sources.",
      citations: [],
      questionType: "knowledge_question",
      steps: ["getTeamContext"],
    });
  });

  it("trims the question", async () => {
    await post("hr_key").send({ question: "  leave?  " });

    expect(mocks.ask).toHaveBeenCalledWith({ team: "hr_key", question: "leave?" });
  });

  it.each([
    ["missing question", {}],
    ["empty question", { question: "   " }],
    ["non-text question", { question: 5 }],
    ["too long question", { question: "x".repeat(501) }],
  ])("rejects %s", async (_label, body) => {
    const res = await post("hr_key").send(body);

    expect(res.status).toBe(400);
    expect(mocks.ask).not.toHaveBeenCalled();
  });

  it("passes service errors (e.g. Ollama down) to the client as clean JSON", async () => {
    mocks.ask.mockRejectedValue(new HttpError(503, "Language model is unavailable"));

    const res = await post("hr_key").send({ question: "leave?" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Language model is unavailable" });
  });

  it("hides unexpected errors behind a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.ask.mockRejectedValue(new Error("secret internal detail"));

    const res = await post("hr_key").send({ question: "leave?" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
  });
});

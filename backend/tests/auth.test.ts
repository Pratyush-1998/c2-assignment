import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { TEAMS } from "../src/config/teams.js";

const app = createApp();

describe("API key authentication", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps /api/health public", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
  });

  it("rejects a request with no API key", async () => {
    const res = await request(app).get("/api/documents");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid or missing API key" });
  });

  it("rejects a wrong API key with the same response as a missing one", async () => {
    const missing = await request(app).get("/api/documents");
    const wrong = await request(app).get("/api/documents").set("x-api-key", "not-a-real-key-123456");

    expect(wrong.status).toBe(missing.status);
    expect(wrong.body).toEqual(missing.body);
  });

  it("does not accept the key from the query string or body", async () => {
    const viaQuery = await request(app).get(`/api/documents?api_key=${env.apiKeys.hr_key}`);
    const viaBody = await request(app).post("/api/documents/search").send({ query: "x", apiKey: env.apiKeys.hr_key });

    expect(viaQuery.status).toBe(401);
    expect(viaBody.status).toBe(401);
  });

  it("accepts each team's key", async () => {
    for (const team of TEAMS) {
      const res = await request(app).get("/api/documents").set("x-api-key", env.apiKeys[team]);
      expect(res.status).toBe(200);
    }
  });

  it("never writes API keys to the logs", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    const badKey = "super-secret-wrong-key-999";

    await request(app).get("/api/documents").set("x-api-key", badKey); // failed login
    await request(app).get("/api/documents").set("x-api-key", env.apiKeys.hr_key); // successful login

    await request(app).get("/api/documents?token=query-secret-value").set("x-api-key", badKey);

    const everythingLogged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(everythingLogged).not.toContain("query-secret-value"); // query strings are never logged
    expect(everythingLogged).toContain("/api/documents"); // ...but the path is, so logs stay useful
    expect(everythingLogged).not.toContain(badKey);
    for (const team of TEAMS) {
      expect(everythingLogged).not.toContain(env.apiKeys[team]);
    }
  });
});

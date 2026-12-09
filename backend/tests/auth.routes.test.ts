import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { TEAMS } from "../src/config/teams.js";

const app = createApp();

describe("POST /api/auth/login", () => {
  it.each(TEAMS)("issues a session for role %s with the correct passcode", async (role) => {
    const res = await request(app).post("/api/auth/login").send({ role, passcode: env.loginPasscodes[role] });

    expect(res.status).toBe(200);
    expect(res.body.token).toMatch(/^[a-f0-9]{64}$/);
    expect(res.body.user.accessTeam).toBe(role);
  });

  it("rejects a wrong passcode", async () => {
    const res = await request(app).post("/api/auth/login").send({ role: "hr_key", passcode: "wrong-passcode-value" });
    expect(res.status).toBe(401);
  });
});

describe("session bearer auth", () => {
  it("lets a logged-in user call protected APIs without x-api-key", async () => {
    const login = await request(app)
      .post("/api/auth/login")
      .send({ role: "finance_key", passcode: env.loginPasscodes.finance_key });
    const token = login.body.token as string;

    const docs = await request(app).get("/api/documents").set("Authorization", `Bearer ${token}`);
    expect(docs.status).toBe(200);
    expect(docs.body.documents.some((d: { id: string }) => d.id === "fin-001")).toBe(true);
    expect(docs.body.documents.some((d: { id: string }) => d.id === "hr-001")).toBe(false);
  });
});
import { describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { TEAMS } from "../src/config/teams.js";
import { authenticateMcpClient } from "../src/mcp/mcpAuth.js";

describe("authenticateMcpClient", () => {
  it.each(TEAMS)("maps the %s API key to the %s team", (team) => {
    expect(authenticateMcpClient(env.apiKeys[team])).toBe(team);
  });

  it.each([
    ["an empty key", ""],
    ["an unknown key", "demo-not-a-real-key-123456"],
    ["a team name instead of a key", "hr"],
    ["a key with extra characters", `${env.apiKeys.hr_key}x`],
    ["a very long key", "k".repeat(1000)],
  ])("refuses %s", (_label, key) => {
    expect(() => authenticateMcpClient(key)).toThrow("MCP_API_KEY is missing or is not a valid team API key");
  });

  it("never puts the key in the error message", () => {
    const wrongKey = "demo-wrong-key-SHOULD-NOT-APPEAR";

    expect(() => authenticateMcpClient(wrongKey)).toThrow(/^(?!.*SHOULD-NOT-APPEAR)/s);
  });
});

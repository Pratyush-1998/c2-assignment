import { spawnSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";

// Starts the REAL server as a child process, exactly like Claude Desktop does, and talks to it over
// stdin/stdout. No Ollama or ChromaDB is needed: CHROMA_URL points at a port where nothing listens.

const serverArgs = ["--import", "tsx", "src/mcp/server.ts"];

function childEnv(overrides: Record<string, string>): Record<string, string> {
  const base = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
  return { ...base, CHROMA_URL: "http://127.0.0.1:1", ...overrides };
}

describe("MCP server over stdio (real process)", () => {
  it("speaks clean MCP: lists exactly three tools, and reports a down database as a generic error", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: serverArgs,
      env: childEnv({ MCP_API_KEY: env.apiKeys.hr_key }),
      cwd: process.cwd(),
    });
    const client = new Client({ name: "stdio-test", version: "1.0.0" });

    try {
      await client.connect(transport); // fails if anything but protocol messages is written to stdout
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(["get_document_section", "list_sources", "search_knowledge"]);

      const result = (await client.callTool({ name: "list_sources", arguments: {} })) as {
        isError?: boolean;
        content: Array<{ text: string }>;
      };
      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toBe("The knowledge service is temporarily unavailable. Please try again later.");
    } finally {
      await client.close();
    }
  }, 60_000);

  it("refuses to start without a valid API key, and does not print the key", () => {
    const wrongKey = "demo-wrong-key-SHOULD-NOT-APPEAR";

    for (const key of ["", wrongKey]) {
      const run = spawnSync(process.execPath, serverArgs, {
        env: childEnv({ MCP_API_KEY: key }),
        cwd: process.cwd(),
        input: "",
        encoding: "utf8",
        timeout: 30_000,
      });

      expect(run.status).toBe(1);
      expect(run.stdout).toBe(""); // stdout is only for protocol messages
      expect(run.stderr).toContain("MCP_API_KEY is missing or is not a valid team API key");
      expect(run.stderr).not.toContain("SHOULD-NOT-APPEAR");
    }
  }, 60_000);

  it("writes audit entries to stderr only (a denied start, then a tool call), never to stdout", async () => {
    // NODE_ENV=development turns the audit log on (it is silent while running tests).
    const denied = spawnSync(process.execPath, serverArgs, {
      env: childEnv({ MCP_API_KEY: "", NODE_ENV: "development" }),
      cwd: process.cwd(),
      input: "",
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(denied.stdout).toBe("");
    expect(denied.stderr).toMatch(/\[audit\] \{.*"team":"anonymous","action":"mcp_start".*"outcome":"denied","channel":"mcp"/);

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: serverArgs,
      env: childEnv({ MCP_API_KEY: env.apiKeys.hr_key, NODE_ENV: "development" }),
      cwd: process.cwd(),
      stderr: "pipe",
    });
    let stderrText = "";
    transport.stderr?.on("data", (chunk: Buffer) => void (stderrText += chunk.toString()));
    const client = new Client({ name: "stdio-audit-test", version: "1.0.0" });

    try {
      await client.connect(transport); // would fail if the audit line went to stdout
      // list_sources hits Chroma only (no Ollama embed); fails fast when CHROMA_URL is unreachable.
      await client.callTool({ name: "list_sources", arguments: {} });
    } finally {
      await client.close();
    }

    const line = stderrText.split("\n").find((entry) => entry.startsWith("[audit]") && entry.includes("list_sources"));
    expect(line).toBeDefined();
    const entry = JSON.parse((line ?? "").slice("[audit] ".length)) as Record<string, unknown>;
    expect(entry).toMatchObject({ team: "hr_key", action: "list_sources", outcome: "error", channel: "mcp" }); // error: no database in this test
    for (const key of Object.values(env.apiKeys)) expect(stderrText).not.toContain(key);
  }, 60_000);

  it("writes nothing to stdout when it starts and stops, and logs the team (never the key) to stderr", () => {
    const run = spawnSync(process.execPath, serverArgs, {
      env: childEnv({ MCP_API_KEY: env.apiKeys.finance_key }),
      cwd: process.cwd(),
      input: "", // closing stdin = the client went away
      encoding: "utf8",
      timeout: 30_000,
    });

    expect(run.stdout).toBe("");
    expect(run.stderr).toContain("MCP server ready (team: finance_key)");
    for (const key of Object.values(env.apiKeys)) expect(run.stderr).not.toContain(key);
  }, 60_000);
});

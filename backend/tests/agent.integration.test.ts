import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ChromaClient } from "chromadb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { KnowledgeAgent } from "../src/agents/knowledgeAgent.js";
import type { DocumentOwnerTeam, Team } from "../src/config/teams.js";

// INTEGRATION TEST of the whole agent against the REAL Ollama (embeddings + chat model) and the
// REAL ChromaDB. It is skipped by default and it is SLOW: one question takes several model calls
// (about 1 to 2 minutes each on a laptop CPU).
// To run it, start Ollama + ChromaDB (see README), run `ollama pull llama3.2`, then:
//     PowerShell:  $env:AGENT_INTEGRATION="1"; npm test -- agent.integration
//
// It uses its own temporary collection, which is deleted at the end.

const enabled = process.env.AGENT_INTEGRATION === "1";
const collectionName = `agent_integration_test_${Date.now()}`;
const NO_ANSWER = "I don't know based on the available knowledge sources.";
const SLOW = 600_000;

type ManifestEntry = {
  file: string;
  documentId: string;
  documentName: string;
  team: "public" | DocumentOwnerTeam;
  visibility: "public" | "team";
  version: string;
  lastUpdated: string;
};

const manifest = JSON.parse(readFileSync(join(process.cwd(), "sample-documents", "manifest.json"), "utf8")) as ManifestEntry[];

describe.skipIf(!enabled)("knowledge agent with real Ollama + ChromaDB", () => {
  let agent: KnowledgeAgent;

  beforeAll(async () => {
    process.env.CHROMA_COLLECTION = collectionName; // must be set BEFORE the app config is loaded
    const { getRagServices } = await import("../src/services/rag/index.js");
    const { getKnowledgeAgent } = await import("../src/agents/index.js");

    for (const entry of manifest) {
      await getRagServices().ingestion.ingest({
        ...entry,
        file: readFileSync(join(process.cwd(), "sample-documents", entry.file)),
        fileName: entry.file,
      });
    }
    agent = getKnowledgeAgent();
  }, 180_000);

  afterAll(async () => {
    const { env } = await import("../src/config/env.js");
    const url = new URL(env.chromaUrl);
    await new ChromaClient({ host: url.hostname, port: Number(url.port) }).deleteCollection({ name: collectionName });
  });

  it("answers an HR question from the HR document, with a section and version citation", async () => {
    const result = await agent.ask({ team: "hr_key", question: "How much parental leave do birth mothers get?" });

    expect(result.outcome).toBe("answered");
    expect(result.content).toMatch(/26/);
    expect(result.citations[0]).toMatchObject({
      documentName: "Employee Leave Policy",
      section: "Section 3 - Parental Leave",
      version: "3.2",
    });
  }, SLOW);

  it("answers exactly 'I don't know...' when the same HR question comes from the Engineering team", async () => {
    const result = await agent.ask({ team: "general_key", question: "How much parental leave do birth mothers get?" });

    expect(result).toMatchObject({ outcome: "unknown", content: NO_ANSWER, citations: [] });
  }, SLOW);

  it("answers exactly 'I don't know...' when the documents do not contain the answer", async () => {
    const result = await agent.ask({ team: "hr_key", question: "What is the Wi-Fi password in the office?" });

    expect(result).toMatchObject({ outcome: "unknown", content: NO_ANSWER, citations: [] });
  }, SLOW);
});

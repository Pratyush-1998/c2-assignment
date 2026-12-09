import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDocumentOwnerTeam } from "../config/teams.js";
import { getRagServices } from "../services/rag/index.js";
import { describeError } from "../utils/errors.js";

// Loads markdown from backend/sample-documents/sample_docs/ only (see manifest.json).
// Run:  npm run ingest:samples      (needs Ollama and ChromaDB running; see README)
//
// Legacy paths outside sample_docs/ are ignored. Re-run ingest after manifest or corpus changes.
// Leave Policy v1 is listed BEFORE v2 in manifest.json so both share documentId hr-leave-policy and v2 replaces v1.

interface ManifestEntry {
  file: string;
  documentId: string;
  documentName: string;
  team: string;
  visibility: string;
  version: string;
  lastUpdated: string;
}

const samplesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "sample-documents");
const SAMPLE_DOCS_PREFIX = "sample_docs/";
const manifest = JSON.parse(readFileSync(join(samplesDir, "manifest.json"), "utf8")) as ManifestEntry[];
const { ingestion } = getRagServices();

let failures = 0;

for (const entry of manifest) {
  if (!entry.file.startsWith(SAMPLE_DOCS_PREFIX) || !entry.file.endsWith(".md")) {
    console.error(`Skipped ${entry.file}: manifest must list only ${SAMPLE_DOCS_PREFIX}*.md files`);
    failures++;
    continue;
  }

  const team = entry.team === "public" || isDocumentOwnerTeam(entry.team) ? entry.team : null;
  const visibility = entry.visibility === "public" || entry.visibility === "team" ? entry.visibility : null;

  if (!team || !visibility) {
    console.error(`Skipped ${entry.file}: invalid team or visibility in manifest.json`);
    failures++;
    continue;
  }

  try {
    const result = await ingestion.ingest({
      file: readFileSync(join(samplesDir, entry.file)),
      fileName: entry.file,
      team,
      visibility,
      documentId: entry.documentId,
      documentName: entry.documentName,
      version: entry.version,
      lastUpdated: entry.lastUpdated,
    });
    console.log(`OK   ${entry.documentName} [${team}/${visibility}] -> ${result.chunkCount} chunks, ${result.sectionCount} sections`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${entry.documentName}: ${describeError(error)}`);
  }
}

console.log(failures === 0 ? "Done." : `Done with ${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);

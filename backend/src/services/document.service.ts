import type { Team } from "../config/teams.js";
import { documentRepository, type DocumentMetadata } from "../database/documentRepository.js";
import { documentNotFound } from "../utils/errors.js";
import { canTeamAccess } from "./access.service.js";

// ACCESS CONTROL LIVES HERE. Every function takes the `team` that the authenticate
// middleware identified from the API key. That team is NEVER read from a request body or query.
//
// Pattern used everywhere:  1) load metadata  2) check access  3) only then load content.

export interface DocumentDetails extends DocumentMetadata {
  content: string;
}

export interface SearchResult extends DocumentMetadata {
  snippet: string;
}

// Lists ONLY documents the team may see (and never their content).
export async function listDocumentsForTeam(team: Team): Promise<DocumentMetadata[]> {
  const all = await documentRepository.listMetadata();
  return all.filter((doc) => canTeamAccess(team, doc.visibility));
}

export async function getDocumentForTeam(team: Team, documentId: string): Promise<DocumentDetails> {
  const metadata = await documentRepository.findMetadata(documentId);

  // "Does not exist" and "not allowed" take the exact same path and throw the exact same
  // error, so a caller cannot tell the two cases apart.
  if (!metadata || !canTeamAccess(team, metadata.visibility)) {
    throw documentNotFound();
  }

  // Access is allowed, so it is now safe to read the content.
  const content = await documentRepository.getContent(documentId);
  if (content === undefined) {
    throw documentNotFound();
  }

  return { ...metadata, content };
}

// Simple keyword search. We filter by permission FIRST, so the content of a restricted
// document is never even read, let alone searched or returned.
// A future AI retrieval step (ChromaDB) must follow the same rule.
export async function searchDocumentsForTeam(team: Team, query: string): Promise<SearchResult[]> {
  const allowed = await listDocumentsForTeam(team);
  const needle = query.toLowerCase();
  const results: SearchResult[] = [];

  for (const doc of allowed) {
    const content = (await documentRepository.getContent(doc.id)) ?? "";
    const matches = doc.title.toLowerCase().includes(needle) || content.toLowerCase().includes(needle);

    if (matches) {
      results.push({ ...doc, snippet: content.slice(0, 150) });
    }
  }

  return results;
}

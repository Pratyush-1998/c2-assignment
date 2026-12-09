import type { Team } from "../../config/teams.js";
import { logger } from "../../utils/logger.js";
import { canTeamAccessChunk } from "../access.service.js";
import type { ChunkMetadata, DocumentOwner, DocumentVisibility } from "./ragTypes.js";
import type { VectorStore } from "./vectorStore.service.js";

// CATALOG: "what documents can I read?" and "show me this section".
// (RetrievalService answers "what is relevant to my question?".)
//
// Same security design as retrieval:
//   1. the vector store is asked WITH the team filter (restricted chunks are never returned),
//   2. every record is re-checked here against the access rule (second, independent safety net),
//   3. a missing document, a restricted document and a missing section all give the same result: null.

export interface SourceFilters {
  visibility?: DocumentVisibility; // "public" = company-wide documents, "team" = documents owned by your team
  nameContains?: string; // case-insensitive part of the document name
}

export interface SourceInfo {
  documentId: string;
  documentName: string;
  owner: DocumentOwner; // "public" or the team that owns it (always the caller's own team)
  visibility: DocumentVisibility;
  version: string;
  lastUpdated: string;
  sections: string[]; // in reading order: use these names with get_document_section
}

export interface SectionContent {
  documentId: string;
  documentName: string;
  section: string;
  version: string;
  lastUpdated: string;
  text: string;
  truncated: boolean; // true if the section was longer than MAX_SECTION_CHARS
}

export const MAX_SECTION_CHARS = 8000;
const MIN_OVERLAP_CHARS = 20; // shorter matches are probably a coincidence, not chunk overlap

export class CatalogService {
  private readonly vectorStore: Pick<VectorStore, "listChunkMetadataForTeam" | "getDocumentChunksForTeam">;

  constructor(vectorStore: Pick<VectorStore, "listChunkMetadataForTeam" | "getDocumentChunksForTeam">) {
    this.vectorStore = vectorStore;
  }

  // Lists the documents the team may read, optionally narrowed by filters.
  // Filters can only REMOVE documents from what the team may already read.
  async listSources(team: Team, filters: SourceFilters = {}): Promise<SourceInfo[]> {
    const all = await this.vectorStore.listChunkMetadataForTeam(team);
    const allowed = this.keepAllowed(team, all, (metadata) => metadata);

    const byDocument = new Map<string, ChunkMetadata[]>();
    for (const metadata of allowed) {
      byDocument.set(metadata.documentId, [...(byDocument.get(metadata.documentId) ?? []), metadata]);
    }

    const namePart = filters.nameContains?.trim().toLowerCase();
    const sources: SourceInfo[] = [];

    for (const chunks of byDocument.values()) {
      const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
      const first = sorted[0] as ChunkMetadata; // a group always has at least one chunk

      if (filters.visibility && first.visibility !== filters.visibility) continue;
      if (namePart && !first.documentName.toLowerCase().includes(namePart)) continue;

      sources.push({
        documentId: first.documentId,
        documentName: first.documentName,
        owner: first.team,
        visibility: first.visibility,
        version: first.version,
        lastUpdated: first.lastUpdated,
        sections: [...new Set(sorted.map((chunk) => chunk.section))],
      });
    }

    return sources.sort((a, b) => a.documentName.localeCompare(b.documentName));
  }

  // Returns the full text of one section, or null. null means "not found" for ALL of these reasons
  // (and callers must not tell them apart): no such document, the team may not read it, no such section.
  async getSection(team: Team, documentId: string, section: string): Promise<SectionContent | null> {
    const stored = await this.vectorStore.getDocumentChunksForTeam(team, documentId);
    const chunks = this.keepAllowed(team, stored, (chunk) => chunk.metadata).filter(
      (chunk) => chunk.metadata.documentId === documentId,
    );

    const sectionName = findSectionName(
      chunks.map((chunk) => chunk.metadata.section),
      section,
    );
    if (sectionName === null) return null;

    const sectionChunks = chunks
      .filter((chunk) => chunk.metadata.section === sectionName)
      .sort((a, b) => a.metadata.chunkIndex - b.metadata.chunkIndex);
    const first = sectionChunks[0]?.metadata as ChunkMetadata;

    const fullText = mergeOverlappingChunks(sectionChunks.map((chunk) => chunk.text));
    const truncated = fullText.length > MAX_SECTION_CHARS;

    return {
      documentId: first.documentId,
      documentName: first.documentName,
      section: first.section,
      version: first.version,
      lastUpdated: first.lastUpdated,
      text: truncated ? `${fullText.slice(0, MAX_SECTION_CHARS).trimEnd()}...` : fullText,
      truncated,
    };
  }

  // Safety net: the database filter should already have removed everything restricted.
  // If anything slips through (a bug, a misconfigured database), drop it and raise the alarm.
  private keepAllowed<T>(team: Team, records: T[], metadataOf: (record: T) => ChunkMetadata): T[] {
    const allowed = records.filter((record) => canTeamAccessChunk(team, metadataOf(record)));

    if (allowed.length !== records.length) {
      // Only counts and the team are logged, never the restricted text.
      logger.error(
        `SECURITY: vector store returned ${records.length - allowed.length} chunk(s) the ${team} team may not read. They were dropped.`,
      );
    }
    return allowed;
  }
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

// Finds which stored section the caller means.
//   1. exact match, ignoring case and extra spaces:     "section 2.1 - annual leave"
//   2. otherwise, a short form that identifies exactly ONE section:   "Section 2.1"
// "Section 2" is NOT accepted when both "Section 2.1" and "Section 2.2" exist (ambiguous), and
// "Section 2" does not match "Section 2.1" (the next character must start a new word or a dash).
// Returns the stored section name, or null.
function findSectionName(storedSections: string[], requested: string): string | null {
  const wanted = normalize(requested);
  if (wanted === "") return null;

  const unique = [...new Set(storedSections)];

  const exact = unique.find((name) => normalize(name) === wanted);
  if (exact) return exact;

  const prefixMatches = unique.filter((name) => {
    const stored = normalize(name);
    return stored.startsWith(wanted) && /^[\s\-:\u2013\u2014]/.test(stored.slice(wanted.length));
  });
  return prefixMatches.length === 1 ? (prefixMatches[0] as string) : null;
}

// Chunks of one section overlap: each chunk starts with the last sentence(s) of the previous one.
// To rebuild the section we remove that repeated part. If no overlap is found, we just join them.
export function mergeOverlappingChunks(texts: string[]): string {
  let merged = texts[0] ?? "";

  for (const next of texts.slice(1)) {
    const overlap = longestOverlap(merged, next);
    merged += overlap >= MIN_OVERLAP_CHARS ? next.slice(overlap) : `\n\n${next}`;
  }
  return merged;
}

// Length of the longest piece that is both the END of `first` and the START of `second`.
function longestOverlap(first: string, second: string): number {
  for (let length = Math.min(first.length, second.length); length >= MIN_OVERLAP_CHARS; length--) {
    if (first.endsWith(second.slice(0, length))) return length;
  }
  return 0;
}

import documentsJson from "../mocks/documents.json";
import type { KnowledgeDocument, UploadDocumentInput } from "../types/document";
import { mockRequest } from "./mockApi";

// MOCK: lives in memory, so uploaded documents disappear on page refresh.
let documents = documentsJson as KnowledgeDocument[];

export function getDocuments(delayMs?: number): Promise<KnowledgeDocument[]> {
  return mockRequest(documents, delayMs);
}

export function uploadDocument(input: UploadDocumentInput): Promise<KnowledgeDocument> {
  const created: KnowledgeDocument = {
    id: `doc-${Date.now()}`,
    name: input.title,
    description: input.description,
    department: input.department,
    version: input.version,
    lastUpdated: new Date().toISOString().slice(0, 10),
    accessStatus: "granted",
    teamAccess: input.teamAccess,
  };

  documents = [created, ...documents];
  return mockRequest(created, 900);
}

import type { DocumentOwnerTeam } from "../config/teams.js";

// DEMO data layer: documents live in memory. Later this file will talk to ChromaDB,
// and the services that call it will not need to change.
//
// IMPORTANT DESIGN RULE: metadata (id, title, visibility) and content are read by
// SEPARATE functions. A service can check permissions using metadata only, and only
// call getContent() once access is allowed. The repository does NOT check permissions;
// that is the service's job (see document.service.ts).

// "public" = every team can read it. Otherwise only that one team can.
export type Visibility = "public" | DocumentOwnerTeam;

export interface DocumentMetadata {
  id: string;
  title: string;
  visibility: Visibility;
}

interface DocumentRecord extends DocumentMetadata {
  content: string;
}

const documents: DocumentRecord[] = [
  { id: "pub-001", title: "Company Holiday Calendar", visibility: "public", content: "Office closed on 25 Dec and 1 Jan. (demo data)" },
  { id: "pub-002", title: "Code of Conduct", visibility: "public", content: "Treat colleagues with respect. (demo data)" },
  { id: "hr-001", title: "Salary Bands", visibility: "hr", content: "HR-CONFIDENTIAL: Level 3 band is 70k-90k. (demo data)" },
  { id: "hr-002", title: "Employee Leave Policy", visibility: "hr", content: "HR-CONFIDENTIAL: 24 days of annual leave. (demo data)" },
  { id: "fin-001", title: "FY27 Budget Forecast", visibility: "finance", content: "FINANCE-CONFIDENTIAL: Budget is 4.2M. (demo data)" },
  { id: "fin-002", title: "Expense Reimbursement Policy", visibility: "finance", content: "FINANCE-CONFIDENTIAL: Claims above 500 need approval. (demo data)" },
  { id: "eng-001", title: "Production Runbook", visibility: "engineering", content: "ENGINEERING-CONFIDENTIAL: Restart the API with the deploy script. (demo data)" },
  { id: "eng-002", title: "Engineering Onboarding", visibility: "engineering", content: "ENGINEERING-CONFIDENTIAL: Ask for repo access on day one. (demo data)" },
];

function toMetadata({ id, title, visibility }: DocumentRecord): DocumentMetadata {
  return { id, title, visibility };
}

// Functions are `async` because a real database would be asynchronous.
export const documentRepository = {
  async listMetadata(): Promise<DocumentMetadata[]> {
    return documents.map(toMetadata);
  },

  async findMetadata(id: string): Promise<DocumentMetadata | undefined> {
    const record = documents.find((doc) => doc.id === id);
    return record ? toMetadata(record) : undefined;
  },

  // Only call this AFTER the access check has passed.
  async getContent(id: string): Promise<string | undefined> {
    return documents.find((doc) => doc.id === id)?.content;
  },
};

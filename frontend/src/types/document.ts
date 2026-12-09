// Departments are the "teams" used for access control.
// `as const` lets us reuse the list at runtime (dropdowns) AND as a TypeScript type.
export const DEPARTMENTS = [
  "Human Resources",
  "Engineering",
  "Finance",
  "Legal",
  "IT Security",
  "Sales",
  "Operations",
] as const;

export type Department = (typeof DEPARTMENTS)[number];

// granted    = the current user can read it
// restricted = the user's team has no access
// pending    = the user asked for access and is waiting for approval
export type AccessStatus = "granted" | "restricted" | "pending";

export interface KnowledgeDocument {
  id: string;
  name: string;
  description: string;
  department: Department;
  version: string;
  lastUpdated: string; // ISO date, e.g. "2026-10-14"
  accessStatus: AccessStatus;
  teamAccess: Department[];
}

// What the admin upload form sends to the API.
export interface UploadDocumentInput {
  title: string;
  department: Department;
  version: string;
  description: string;
  changeNotes: string;
  teamAccess: Department[];
  file: File;
}

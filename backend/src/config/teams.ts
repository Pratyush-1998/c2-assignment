// Auth teams (API keys / login roles). Document chunks in Chroma use `DocumentOwnerTeam` (hr, finance, …).

export const TEAMS = ["hr_key", "finance_key", "general_key"] as const;

export type Team = (typeof TEAMS)[number];

/** Team field stored on ingested chunks and demo REST documents. */
export const DOCUMENT_OWNER_TEAMS = ["hr", "finance", "engineering", "public"] as const;

export type DocumentOwnerTeam = (typeof DOCUMENT_OWNER_TEAMS)[number];

export function isTeam(value: unknown): value is Team {
  return typeof value === "string" && (TEAMS as readonly string[]).includes(value);
}

export function isDocumentOwnerTeam(value: unknown): value is DocumentOwnerTeam {
  return typeof value === "string" && (DOCUMENT_OWNER_TEAMS as readonly string[]).includes(value);
}

/** Maps a login/API team to the document owner it may read (team visibility). */
export function documentOwnerForAuthTeam(team: Team): DocumentOwnerTeam | null {
  if (team === "hr_key") return "hr";
  if (team === "finance_key") return "finance";
  return null;
}

/** `general_key` may only retrieve public chunks. */
export function isPublicOnlyTeam(team: Team): boolean {
  return team === "general_key";
}
import { documentOwnerForAuthTeam, isDocumentOwnerTeam, isPublicOnlyTeam, type Team } from "../config/teams.js";
import type { Visibility } from "../database/documentRepository.js";

// THE access rule, in one place:
//   - public documents -> every team
//   - team documents   -> only that team
// Anything else is denied ("deny by default").

export function canTeamAccess(team: Team, visibility: Visibility): boolean {
  if (isPublicOnlyTeam(team)) return visibility === "public";
  if (visibility === "public") return true;
  const owner = documentOwnerForAuthTeam(team);
  return owner !== null && visibility === owner;
}

// The same rule for document CHUNKS stored in the vector database, where access is described
// by two fields: `visibility` ("public" | "team") and `team` (the owner).
// Used as a second safety check after the database filter. Unknown values are denied.
export function canTeamAccessChunk(team: Team, chunk: { team: string; visibility: string }): boolean {
  if (isPublicOnlyTeam(team)) return chunk.visibility === "public";
  if (chunk.visibility === "public") return true;
  if (chunk.visibility === "team") {
    const owner = documentOwnerForAuthTeam(team);
    return owner !== null && isDocumentOwnerTeam(chunk.team) && chunk.team === owner;
  }
  return false;
}
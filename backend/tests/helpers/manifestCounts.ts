import { documentOwnerForAuthTeam, isPublicOnlyTeam, type DocumentOwnerTeam, type Team } from "../../src/config/teams.js";

export type ManifestEntry = {
  file: string;
  documentId: string;
  documentName: string;
  team: "public" | DocumentOwnerTeam;
  visibility: "public" | "team";
  version: string;
  lastUpdated: string;
};

export function visibleSourceCount(manifest: ManifestEntry[], team: Team): number {
  const maySee = (entry: ManifestEntry) => {
    if (isPublicOnlyTeam(team)) return entry.team === "public";
    const owner = documentOwnerForAuthTeam(team);
    if (!owner) return entry.team === "public";
    return entry.team === "public" || entry.team === owner;
  };
  return new Set(manifest.filter(maySee).map((entry) => entry.documentId)).size;
}
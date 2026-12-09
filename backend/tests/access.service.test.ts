import { describe, expect, it } from "vitest";
import { documentOwnerForAuthTeam, isPublicOnlyTeam, TEAMS, type Team } from "../src/config/teams.js";
import type { Visibility } from "../src/database/documentRepository.js";
import { canTeamAccess } from "../src/services/access.service.js";

describe("canTeamAccess", () => {
  it("lets every team read public documents", () => {
    for (const team of TEAMS) {
      expect(canTeamAccess(team, "public")).toBe(true);
    }
  });

  it("lets a team read its own documents", () => {
    for (const team of TEAMS.filter((t) => !isPublicOnlyTeam(t))) {
      const owner = documentOwnerForAuthTeam(team)!;
      expect(canTeamAccess(team, owner)).toBe(true);
    }
  });

  it("does not let general_key read team-only visibility", () => {
    expect(canTeamAccess("general_key", "hr")).toBe(false);
    expect(canTeamAccess("general_key", "finance")).toBe(false);
    expect(canTeamAccess("general_key", "engineering")).toBe(false);
  });

  it("blocks a team from every other team's documents", () => {
    for (const team of TEAMS) {
      const owner = documentOwnerForAuthTeam(team);
      for (const other of ["hr", "finance", "engineering"] as const) {
        if (owner === other) continue;
        expect(canTeamAccess(team, other)).toBe(false);
      }
    }
  });

  it("denies unknown visibility values (deny by default)", () => {
    expect(canTeamAccess("hr_key" as Team, "marketing" as unknown as Visibility)).toBe(false);
  });
});
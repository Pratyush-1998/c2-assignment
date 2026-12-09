import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { TEAMS, isTeam, type Team } from "../config/teams.js";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

const knownPasscodes = TEAMS.map((team) => ({
  team,
  hash: sha256(env.loginPasscodes[team]),
}));

/** Validates role + passcode. Team is never taken from the client without this check. */
export function verifyLogin(role: unknown, passcode: unknown): Team | null {
  if (!isTeam(role) || typeof passcode !== "string") return null;
  if (passcode.length === 0 || passcode.length > 256) return null;

  const presented = sha256(passcode);
  let matched: Team | null = null;
  for (const entry of knownPasscodes) {
    if (entry.team !== role) continue;
    if (timingSafeEqual(entry.hash, presented)) matched = entry.team;
  }
  return matched;
}
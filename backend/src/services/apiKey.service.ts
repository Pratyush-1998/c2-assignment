import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { TEAMS, type Team } from "../config/teams.js";

// Turns an API key into a team. This file never logs or returns a key.

const MAX_KEY_LENGTH = 256;

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

// At startup we keep only the HASH of each key in memory, not the key itself.
const knownKeys = TEAMS.map((team) => ({ team, hash: sha256(env.apiKeys[team]) }));

// Returns the team that owns this key, or null if the key is unknown.
export function findTeamByApiKey(presentedKey: string): Team | null {
  if (presentedKey.length === 0 || presentedKey.length > MAX_KEY_LENGTH) return null;

  const presentedHash = sha256(presentedKey);
  let matchedTeam: Team | null = null;

  // Why hash + timingSafeEqual?
  // A normal `===` string comparison stops at the first different character, so the time it
  // takes can leak how many leading characters were right. Hashing makes both sides the same
  // length, and timingSafeEqual always takes the same time. We also check every team
  // instead of stopping at the first match.
  for (const known of knownKeys) {
    if (timingSafeEqual(known.hash, presentedHash)) {
      matchedTeam = known.team;
    }
  }

  return matchedTeam;
}

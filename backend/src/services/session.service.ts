import { randomBytes } from "node:crypto";
import type { Team } from "../config/teams.js";

interface SessionRecord {
  team: Team;
  createdAt: number;
}

const TTL_MS = 8 * 60 * 60 * 1000;
const sessions = new Map<string, SessionRecord>();

function pruneExpired(): void {
  const now = Date.now();
  for (const [token, record] of sessions) {
    if (now - record.createdAt > TTL_MS) sessions.delete(token);
  }
}

export function createSession(team: Team): string {
  pruneExpired();
  const token = randomBytes(32).toString("hex");
  sessions.set(token, { team, createdAt: Date.now() });
  return token;
}

export function getTeamForSession(token: string): Team | null {
  if (!token || token.length > 256) return null;
  pruneExpired();
  const record = sessions.get(token);
  if (!record || Date.now() - record.createdAt > TTL_MS) {
    if (record) sessions.delete(token);
    return null;
  }
  return record.team;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}
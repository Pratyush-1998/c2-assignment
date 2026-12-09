import type { NextFunction, Request, Response } from "express";
import type { Team } from "../config/teams.js";
import { findTeamByApiKey } from "../services/apiKey.service.js";
import { getTeamForSession } from "../services/session.service.js";
import { HttpError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { getSafePath } from "../utils/safePath.js";

// What we know about the caller after authentication.
export interface AuthContext {
  team: Team;
  sessionToken?: string;
}

const API_KEY_HEADER = "x-api-key";
const BEARER_PREFIX = "Bearer ";

function teamFromRequest(req: Request): { team: Team; sessionToken?: string } | null {
  const apiKey = req.header(API_KEY_HEADER);
  if (apiKey) {
    const team = findTeamByApiKey(apiKey);
    return team ? { team } : null;
  }

  const authorization = req.header("authorization");
  if (authorization?.startsWith(BEARER_PREFIX)) {
    const token = authorization.slice(BEARER_PREFIX.length).trim();
    const team = getTeamForSession(token);
    return team ? { team, sessionToken: token } : null;
  }

  return null;
}

// SECURITY: team from x-api-key OR login session Bearer token only.
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const resolved = teamFromRequest(req);

  if (!resolved) {
    logger.warn(`Authentication failed: ${req.method} ${getSafePath(req)}`);
    next(new HttpError(401, "Invalid or missing API key"));
    return;
  }

  req.auth = { team: resolved.team, sessionToken: resolved.sessionToken };
  next();
}

export function getAuthenticatedTeam(req: Request): Team {
  if (!req.auth) {
    throw new HttpError(401, "Invalid or missing API key");
  }
  return req.auth.team;
}

export function getAuthenticatedSessionToken(req: Request): string | undefined {
  return req.auth?.sessionToken;
}